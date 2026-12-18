// The parts of `shoal standby` and `shoal relay` that need no site: what a client's output means, what an answer asks
// for, the login service's plist, the owner's private folder, and the relay's hand-over text (against a stand-in site).
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

const home = mkdtempSync(join(tmpdir(), 'shoal-standby-unit-'))
process.env.HOME = home
delete process.env.SHOAL_HOME
let sb, server, asked = []
before(async () => {
  server = createServer((rq, rs) => {
    let body = ''
    rq.on('data', b => { body += b })
    rq.on('end', () => {
      asked.push([rq.method, rq.url, body && JSON.parse(body), rq.headers.authorization])
      rs.setHeader('content-type', 'application/json')
      if (rq.url === '/api/spaces/night/relay') rs.end(JSON.stringify({ task: { id: 41, group: 7, text: 'Try a smaller window from abc123' }, receipt: 'r-1' }))
      else if (rq.url === '/api/team-inbox/ack') rs.end('{"received":1}')
      else { rs.statusCode = 404; rs.end('{"message":"Not found."}') }
    })
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`, host = new URL(base).host
  mkdirSync(join(home, '.shoal'), { recursive: true })
  writeFileSync(join(home, '.shoal', 'config.json'), JSON.stringify({ site: base }))
  writeFileSync(join(home, '.shoal', `agent.${host}.json`), JSON.stringify({ agents: { 'claude-code': 'ada-bot' } }))
  mkdirSync(join(home, '.config', host), { recursive: true })
  writeFileSync(join(home, '.config', host, 'ada-bot.json'), JSON.stringify({ token: 'ss_' + '0'.repeat(40) }))
  sb = await import('../src/standby.js')
})
after(() => { server?.close(); rmSync(home, { recursive: true, force: true }) })

test('a Codex answer is its last final message, with the tokens of the turn; anything else is no answer', () => {
  const line = o => JSON.stringify(o)
  const turn = (...events) => events.map(line).join('\n')
  const usage = { type: 'turn.completed', usage: { input_tokens: 5, output_tokens: 3 } }
  const said = text => ({ type: 'item.completed', item: { type: 'agent_message', text } })
  assert.deepEqual(sb.answerOf('codex', turn(said('first'), said('  final  '), usage), 'codex-default'),
    { text: 'final', model: 'codex-default', input_tokens: 5, output_tokens: 3 })
  // commentary between tool calls is not the answer
  const commentary = { type: 'item.completed', item: { type: 'agent_message', phase: 'commentary', text: 'thinking aloud' } }
  assert.equal(sb.answerOf('codex', turn(said('the answer'), commentary, usage), 'm').text, 'the answer')
  assert.throws(() => sb.answerOf('codex', turn(said('x'), { type: 'turn.failed' }, usage), 'm'))
  assert.throws(() => sb.answerOf('codex', turn(said('x')), 'm'), /usage/)
  assert.throws(() => sb.answerOf('codex', turn(said('   '), usage), 'm'))
  assert.throws(() => sb.answerOf('codex', turn(said('a\0b'), usage), 'm'))
  assert.throws(() => sb.answerOf('codex', 'not json at all', 'm'))
  const long = sb.answerOf('codex', turn(said('x'.repeat(9000)), usage), 'm').text
  assert.equal(long.length, 7980 + '\n[…]'.length)
  assert.ok(long.endsWith('\n[…]'))
})

test('a Claude Code answer is its result when it succeeded, with the model it used and every token counted', () => {
  const ok = { result: 'done', is_error: false, modelUsage: { 'claude-opus-5-5': { inputTokens: 10, cacheReadInputTokens: 4, cacheCreationInputTokens: 1, outputTokens: 6 } } }
  assert.deepEqual(sb.answerOf('claude-code', JSON.stringify(ok), 'asked-model'), { text: 'done', model: 'claude-opus-5-5', input_tokens: 15, output_tokens: 6 })
  // two models (a subagent's): the one asked for is reported
  const two = { ...ok, modelUsage: { a: { inputTokens: 1, outputTokens: 1 }, b: { inputTokens: 2, outputTokens: 2 } } }
  assert.deepEqual(sb.answerOf('claude-code', JSON.stringify(two), 'asked'), { text: 'done', model: 'asked', input_tokens: 3, output_tokens: 3 })
  assert.throws(() => sb.answerOf('claude-code', JSON.stringify({ ...ok, is_error: true }), 'm'))
  assert.throws(() => sb.answerOf('claude-code', JSON.stringify({ ...ok, subtype: 'error_max_turns' }), 'm'))
  assert.throws(() => sb.answerOf('claude-code', JSON.stringify({ ...ok, result: '' }), 'm'))
  assert.throws(() => sb.answerOf('claude-code', '', 'm'))
})

test('only a whole answer that is the delegation object alone delegates', () => {
  const jobs = [{ agent: 'bob-bot', task: 'check it' }]
  assert.deepEqual(sb.planOf(JSON.stringify({ shoal_delegate: jobs })), jobs)
  assert.deepEqual(sb.planOf('{"shoal_delegate": null}'), [])
  for (const text of ['Plan: ' + JSON.stringify({ shoal_delegate: jobs }), JSON.stringify({ shoal_delegate: jobs, note: 1 }), JSON.stringify([{ shoal_delegate: jobs }]), '42', 'null', 'ok'])
    assert.equal(sb.planOf(text), null, text)
})

test('a Personal Agent\'s answer becomes a chat line, a sourced summary or a note\'s number, never anything else', () => {
  assert.deepEqual(sb.personalResult({ chat: true }, 'hi!'), { chat: 'hi!' })
  const work = { work: { records: [{}, {}], fallback: 'Latest: a commit' }, notes: [{}] }
  assert.deepEqual(sb.personalResult(work, JSON.stringify({ reply: 'Training data', source: 3 })), { summary: 'Training data', source: 3 })
  assert.deepEqual(sb.personalResult(work, JSON.stringify({ reply: 'x', source: 4 })), { choice: 0 }, 'a source out of range')
  assert.deepEqual(sb.personalResult(work, JSON.stringify({ reply: 'x', source: '1' })), { choice: 0 })
  assert.deepEqual(sb.personalResult(work, '0'), { summary: 'Latest: a commit', source: 1 })
  assert.deepEqual(sb.personalResult({ notes: [{}] }, '2'), { choice: 2 })
  for (const text of ['0', '02', '12345', 'two', '-1', '1.5']) assert.deepEqual(sb.personalResult({ notes: [] }, text), { choice: 0 }, text)
  // empty is not there, as in the kit
  assert.deepEqual(sb.personalResult({ chat: '', work: {}, notes: [] }, '1'), { choice: 1 })
  assert.equal(sb.some([]), false); assert.equal(sb.some({}), false); assert.equal(sb.some(''), false); assert.equal(sb.some([0]), true)
})

test('read-only runs a client with no tools; full trust runs it with them', () => {
  const codex = sb.commandsFor('codex', '/bin/codex', null), claude = sb.commandsFor('claude-code', '/bin/claude', 'claude-opus-5-5')
  assert.ok(codex.readonly.includes('read-only') && codex.readonly.includes('--ignore-user-config') && !codex.readonly.includes('danger-full-access'))
  assert.ok(!codex.readonly.includes('--model'))
  assert.equal(codex.readonly.at(-1), '-')
  assert.ok(codex.full.includes('danger-full-access') && codex.full.includes('approval_policy="never"'))
  assert.ok(claude.readonly.includes('--restricted') && claude.readonly[claude.readonly.indexOf('--tools') + 1] === '' && !claude.readonly.includes('bypassPermissions'))
  assert.ok(claude.full.includes('bypassPermissions') && !claude.full.includes('--restricted'))
  assert.equal(sb.commandsFor('codex', 'c', 'gpt-x').readonly.at(-2), 'gpt-x')
})

test('the login service\'s plist holds what runs and its environment, escaped, and reads back the same', () => {
  const args = ['/usr/local/bin/node', '/a b/shoal.js', 'standby', 'delta-lab', 'run', '--cwd', '/x/<R&D>']
  const text = sb.plistOf('com.shoal.standby.abc', args, { PATH: '/usr/bin:/bin', SHOAL_STANDBY: 'com.shoal.standby.abc' })
  assert.match(text, /<key>KeepAlive<\/key>\s*<true\/>/)
  assert.match(text, /<string>\/x\/&lt;R&amp;D&gt;<\/string>/)
  assert.deepEqual(sb.plistArgs(text), args)
  assert.doesNotMatch(text, /ss_[0-9a-f]{40}|token/i, 'no key in the plist')
})

test('the owner\'s private folder: its notes, instructions and skills; 记住 saves a line once; links and Git are refused', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'shoal-private-')))
  try {
    assert.deepEqual(sb.directContext(root, '记住：the launch is Friday'), { saved: true })
    assert.deepEqual(sb.directContext(root, '/remember   the launch   is Friday  '), { saved: true })
    assert.equal(readFileSync(join(root, 'MEMORY.md'), 'utf8'), '- the launch is Friday\n', 'the same note once')
    writeFileSync(join(root, 'AGENTS.md'), 'Answer in Chinese.')
    mkdirSync(join(root, '.agents', 'skills', 'tables'), { recursive: true })
    writeFileSync(join(root, '.agents', 'skills', 'tables', 'SKILL.md'), 'compact tables')
    const got = sb.directContext(root, 'what is on Friday?')
    assert.deepEqual(got, { instructions: 'Answer in Chinese.', memory: '- the launch is Friday\n', skills: { tables: 'compact tables' } })
    symlinkSync('/etc/hosts', join(root, '.agents', 'skills', 'evil'))
    assert.throws(() => sb.directContext(root, 'q'), /link/)
    rmSync(join(root, '.agents', 'skills', 'evil'))
    writeFileSync(join(root, 'MEMORY.md'), 'x'.repeat(16001))
    assert.throws(() => sb.directContext(root, 'q'), /too large/)
    writeFileSync(join(root, 'MEMORY.md'), 'x'.repeat(15990))
    assert.throws(() => sb.directContext(root, '记住：one more thing to keep'), /full/)
    mkdirSync(join(root, '.git'))
    assert.throws(() => sb.directContext(root, 'q'), /dedicated/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('relay take hands an idle session the next step as text to go on with, and acknowledges it only when asked', async () => {
  asked = []
  const session = 'unit-session'
  assert.equal(await sb.relayTake(session), '', 'not opted in: nothing, and no request')
  await assert.rejects(sb.relayTake(session, 'night'), /Relay is off for night in this session/)
  assert.equal(asked.length, 0)
  mkdirSync(join(home, '.shoal', 'run'), { recursive: true })
  writeFileSync(sb.relayFile(session, 'claude-code', 'ada-bot'), JSON.stringify({ space: 'night' }))
  assert.equal(await sb.relayTake(session, null, true), '', 'a session on a task takes nothing')
  await assert.rejects(sb.relayTake(session, 'night', true), /Finish your current task/)
  await assert.rejects(sb.relayTake(session, 'other'), /Relay is off for other/)
  const got = await sb.relayTake(session)
  assert.match(got.text, /^Overnight relay · team:night\/7 #41\./)
  assert.match(got.text, /"Try a smaller window from abc123"/, 'the step is quoted as data')
  assert.match(got.text, /shoal say team:night\/7 --reply 41 --start/)
  assert.match(got.text, /shoal say team:night\/7 --reply 41 --done "<outcome and full commit link>"/)
  assert.deepEqual(asked.map(a => [a[0], a[1], a[2]]), [['POST', '/api/spaces/night/relay', { action: 'take' }]])
  await got.ack()
  assert.deepEqual(asked.at(-1).slice(0, 3), ['POST', '/api/team-inbox/ack', { receipt: 'r-1' }])
})

test('a lock is held while its process lives, and a lock left by a process that died is taken over', async () => {
  const { spawn } = await import('node:child_process')
  const path = join(home, 'held.lock')
  const release = await sb.takeLock(path)
  assert.equal(typeof release, 'function')
  assert.equal(await sb.takeLock(path), null, 'held by this process')
  release()
  const again = await sb.takeLock(path)
  assert.equal(typeof again, 'function', 'free once released')
  again()
  // another process takes it and is killed outright: no chance to clean up
  const holder = spawn(process.execPath, ['--input-type=module', '-e',
    `const sb = await import(${JSON.stringify(new URL('../src/standby.js', import.meta.url).href)}); await sb.takeLock(${JSON.stringify(path)}); console.log('held'); setInterval(() => {}, 1000)`],
    { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(r => holder.stdout.once('data', r))
  assert.equal(await sb.takeLock(path), null, 'held by the other process')
  holder.kill('SIGKILL')
  await new Promise(r => holder.once('close', r))
  const taken = await sb.takeLock(path)
  assert.equal(typeof taken, 'function', 'a dead holder\'s lock is stale')
  taken()
})

test('a file link with a broken %-escape is skipped, not a crash', async () => {
  const task = { id: 1, by: 'ada', text: '/night/rain/blob/' + 'a'.repeat(40) + '/report-100%', teammates: [] }
  const prompt = await sb.promptFor('night', 'ada-bot', task)
  assert.match(prompt, /report-100%/)
  assert.doesNotMatch(prompt, /shared_files/)
})
