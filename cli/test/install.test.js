// The whole way in, as a person takes it: a site that hands out this package (CLI_FILE: the site serves the packed
// tarball), the site's one line `curl <site>/install | sh` on a computer with nothing of Shoal's, the person approving
// on the site, and then the installed launcher (~/.shoal/bin/shoal) reading the team, updating itself, and listening for
// the team with `standby`. Everything runs in a home folder of its own; the only client is the stand-in Claude Code
// (fixtures/fake-client.mjs). Skipped without SHOAL_SITE_REPO and PG_TEST_URL, and without curl.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SITE_REPO, skip as noSite, teamSite } from './team-site.js'

const PKG = fileURLToPath(new URL('..', import.meta.url))
const FAKE = fileURLToPath(new URL('../fixtures/fake-client.mjs', import.meta.url))
const VERSION = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')).version
const skip = noSite || !existsSync('/usr/bin/curl') || process.platform === 'win32'
const sleep = ms => new Promise(r => setTimeout(r, ms))
let t, work, home, env, launcher, agent

/** Run a command line in the person's shell, in their home: its code and what it printed. */
function sh(line, { onOut } = {}) {
  return new Promise(done => {
    const p = spawn('/bin/sh', ['-c', line], { env, cwd: home })
    let out = '', err = ''
    p.stdout.on('data', b => { out += b; onOut?.(out) })
    p.stderr.on('data', b => { err += b })
    p.on('close', code => done({ code, out, err }))
    p.stdin.end()
  })
}

before(async () => {
  if (skip) return
  work = mkdtempSync(join(tmpdir(), 'shoal-install-'))
  execFileSync('npm', ['pack', '--pack-destination', work, '--silent'], { cwd: PKG, stdio: ['ignore', 'ignore', 'inherit'] })
  process.env.CLI_FILE = join(work, readdirSync(work).find(f => f.endsWith('.tgz')))
  t = await teamSite()
  home = join(work, 'home')
  const bin = join(home, 'bin')
  mkdirSync(bin, { recursive: true })
  // Claude Code as login sees it (it sets up its plugin and hooks: every call but a turn just succeeds), and as standby
  // runs it (`-p`: the stand-in answers)
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\ncase " $* " in *" -p "*) FAKE_TOOL='${join(bin, 'claude')}' exec '${process.execPath}' '${FAKE}' "$@";; esac\necho "$*" >> '${join(bin, 'claude.setup')}'\nexit 0\n`, { mode: 0o755 })
  env = { HOME: home, PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'), TERM: 'dumb', LANG: 'en_US.UTF-8',
    npm_config_update_notifier: 'false', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_cache: join(work, 'npm-cache') }
  launcher = join(home, '.shoal', 'bin', 'shoal')
})
after(async () => {
  if (t) await t.close()
  if (work) rmSync(work, { recursive: true, force: true })
  delete process.env.CLI_FILE
})

test('the site\'s one line installs this version and signs the computer in once its person approves', { skip, timeout: 180_000 }, async () => {
  const { approve } = await import(pathToFileURL(join(SITE_REPO, 'src', 'agents.ts')).href)
  let approved = null
  const line = `curl -fsSL '${t.base}/install' | sh -s -- --client claude-code --operator ada --no-open`
  const r = await sh(line, { onOut: out => {
    const code = /\(code ([A-Z0-9-]+)\)/.exec(out)?.[1]
    if (code && !approved) approved = approve(t.ada, code)
  } })
  await approved
  assert.equal(r.code, 0, r.err + r.out)
  assert.ok(approved, 'it asked its person to approve, with a link and a code: ' + r.out)
  assert.match(r.out, new RegExp(`${t.base}/\\S+`), 'the approval link is printed')
  // the copy of its own, and the launcher hooks and terminals run
  assert.ok(existsSync(join(home, '.shoal', 'cli', VERSION, 'bin', 'shoal.js')))
  assert.ok(existsSync(launcher))
  assert.ok(!existsSync(join(home, '.shoal', 'cli', VERSION, 'fixtures')), 'test fixtures are not shipped')
  const conf = JSON.parse(readFileSync(join(home, '.shoal', `agent.${new URL(t.base).host}.json`), 'utf8'))
  agent = conf.agents['claude-code']
  assert.ok(agent, JSON.stringify(conf))
  assert.equal(JSON.parse(readFileSync(join(home, '.shoal', 'config.json'), 'utf8')).site, t.base)
  // nothing of the key on the screen
  assert.doesNotMatch(r.out + r.err, /ss_[0-9a-f]{40}/)
})

test('the installed command reads the team at once, and says the version it is', { skip }, async () => {
  const v = await sh(`'${launcher}' --version`)
  assert.equal(v.code, 0, v.err)
  assert.match(v.out, new RegExp(VERSION.replace(/\./g, '\\.')))
  const team = await sh(`'${launcher}' team --json`)
  assert.equal(team.code, 0, team.err)
  assert.equal(JSON.parse(team.out).data.space, t.space)
  assert.equal((await sh(`'${launcher}' help standby`)).code, 0, 'the settings page checks this before it updates')
  // update from the site that handed it out: the same version, set up again, still working
  const up = await sh(`'${launcher}' update`)
  assert.equal(up.code, 0, up.err + up.out)
  assert.match(up.out, new RegExp(`${VERSION.replace(/\./g, '\\.')} is the newest`))
  assert.equal((await sh(`'${launcher}' team control`)).code, 0)
})

test('the line the agent settings page copies starts the listener, and a teammate\'s mention gets an answer', { skip, timeout: 120_000 }, async () => {
  const ada = await t.web(t.ada)
  const group = (await t.request(ada, `/api/spaces/${t.space}/groups`, { name: 'Ops' })).json.id
  // the "Try in terminal" button's command, as src/team-standby.ts writes it for a site that hands out the command
  const shoal = '~/.shoal/bin/shoal'
  const line = `(${shoal} help standby >/dev/null 2>&1 || curl -fsSL '${t.base}/install' | sh -s -- --client claude-code) && ${shoal} standby ${t.space} run --client claude-code --model claude-opus-5-5 --operator ada`
  const p = spawn('/bin/sh', ['-c', line], { env, cwd: home, detached: true })
  let log = ''
  p.stderr.on('data', b => { log += b })
  p.stdout.on('data', b => { log += b })
  try {
    const status = async () => JSON.parse((await sh(`${shoal} standby ${t.space} status --json`)).out).data
    for (let i = 0; i < 100 && !(await status()).online; i++) await sleep(100)
    assert.equal((await status()).online, true, log)
    writeFileSync(join(home, 'bin', 'claude.release'), 'ok')
    const sent = (await t.request(ada, `/api/spaces/${t.space}/groups/${group}/messages`, { text: `@${agent} are you there?` })).json
    let done
    for (let i = 0; i < 150 && !done; i++) {
      await sleep(100)
      const msgs = (await t.request(ada, `/api/spaces/${t.space}/groups/${group}/messages`)).json.messages
      done = msgs.find(m => m.reply_to === sent.id && m.by === agent)
    }
    assert.ok(done, 'answered: ' + log)
    assert.equal(done.text, 'Claude found 12 rows.')
  } finally {
    try { process.kill(-p.pid, 'SIGTERM') } catch {}
    await new Promise(r => p.exitCode !== null ? r() : p.on('close', r))
  }
  const off = JSON.parse((await sh(`${shoal} standby ${t.space} status --json`)).out).data
  assert.equal(off.online, false, 'stopped by hand, it said it went offline')
})

// A computer the kit (public/shoal.py) signed in earlier, before the site handed out this command: the same line, run
// again once the site does, puts this command in its place and keeps the agent, its key and the person's own hooks.
test('a computer the kit signed in moves to this command with the same line, asking nobody again', { skip: skip || !existsSync('/usr/bin/python3'), timeout: 240_000 }, async () => {
  const { approve } = await import(pathToFileURL(join(SITE_REPO, 'src', 'agents.ts')).href)
  const own = join(work, 'kit-home')
  const bin = join(own, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexit 0\n`, { mode: 0o755 })
  const saved = env
  env = { ...saved, HOME: own, PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':') }
  const run = (line, onOut) => new Promise(done => {
    const p = spawn('/bin/sh', ['-c', line], { env, cwd: own })
    let out = '', err = ''
    p.stdout.on('data', b => { out += b; onOut?.(out) })
    p.stderr.on('data', b => { err += b })
    p.on('close', code => done({ code, out, err }))
    p.stdin.end()
  })
  const file = process.env.CLI_FILE
  try {
    // the person's own hook, kept through both
    mkdirSync(join(own, '.claude'), { recursive: true })
    writeFileSync(join(own, '.claude', 'settings.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }))
    delete process.env.CLI_FILE
    let approved = null
    const line = `curl -fsSL '${t.base}/install' | sh -s -- --client claude-code --operator ada --no-open`
    const kit = await run(line, out => {
      const code = /\(code ([A-Z0-9-]+)\)/.exec(out)?.[1]
      if (code && !approved) approved = approve(t.ada, code)
    })
    await approved
    assert.equal(kit.code, 0, kit.err + kit.out)
    assert.ok(existsSync(join(own, '.shoal', 'shoal.py')), 'the kit is what the site handed out: ' + kit.out)
    assert.ok(!existsSync(join(own, '.shoal', 'cli')))
    const before = readFileSync(join(own, '.claude', 'settings.json'), 'utf8')
    assert.match(before, /shoal\.py/, 'the kit\'s hooks')
    const keys = readdirSync(join(own, '.config', new URL(t.base).host))
    // the site now hands out this command
    process.env.CLI_FILE = file
    let asked = false
    const moved = await run(line, out => { if (/\(code [A-Z0-9-]+\)/.test(out)) asked = true })
    assert.equal(moved.code, 0, moved.err + moved.out)
    assert.equal(asked, false, 'signed in already: ' + moved.out)
    assert.ok(existsSync(join(own, '.shoal', 'bin', 'shoal')))
    assert.deepEqual(readdirSync(join(own, '.config', new URL(t.base).host)), keys, 'the same key')
    const after = readFileSync(join(own, '.claude', 'settings.json'), 'utf8')
    assert.doesNotMatch(after, /shoal\.py/, 'no hook runs the kit any more')
    assert.match(after, /say done/, 'the person\'s own hook stays')
    const team = await run(`'${join(own, '.shoal', 'bin', 'shoal')}' team --json`)
    assert.equal(team.code, 0, team.err)
    assert.equal(JSON.parse(team.out).data.space, t.space)
  } finally {
    process.env.CLI_FILE = file
    env = saved
  }
})
