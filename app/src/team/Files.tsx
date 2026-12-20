import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { open, save } from "@tauri-apps/plugin-dialog";
import { ChevronRight, Download, FileText, Folder, FolderPlus, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { SessionMarkdown } from "@/components/sessions/reader/SessionMarkdown";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { teamApi, type Desk } from "@/lib/api/team";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { AskText } from "./AskText";
import { Meta } from "./parts";

const leaf = (name: string) => name.split("/").pop() ?? name;
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const TEXT = /\.(md|txt|csv|json|ya?ml|toml|py|ts|js|sh|tex|log)$/i;

function size(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** One file, opened beside the list: text and Markdown as they read, pictures as pictures, anything else to save */
function Preview({ space, name, sha, onSave }: { space: string; name: string; sha: string; onSave: () => void }) {
  const { t } = useTranslation();
  const text = TEXT.test(name);
  const image = IMAGE.test(name);
  const { data, isPending, error } = useQuery({
    queryKey: ["team", "file", space, sha, name],
    enabled: text || image,
    queryFn: () => (text ? teamApi.fileText(space, name, sha) : teamApi.filePreview(space, name, sha)),
    staleTime: Infinity,
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4">
        <FileText className="h-4 w-4 text-fg-3" />
        <h3 className="min-w-0 flex-1 truncate text-body font-medium text-fg-1">{name}</h3>
        <Button variant="neutral" size="compact" onClick={onSave}>
          <Download className="me-1 h-3.5 w-3.5" />
          {t("team.files.save")}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {!text && !image ? (
          <Meta>{t("team.files.noPreview")}</Meta>
        ) : isPending ? (
          <Meta>{t("team.loading")}</Meta>
        ) : error ? (
          <p className="text-body text-danger">{String((error as Error).message)}</p>
        ) : image ? (
          <img src={data} alt={name} className="max-w-full rounded-lg border border-border" />
        ) : /\.md$/i.test(name) ? (
          <div className="text-body text-fg-1">
            <SessionMarkdown content={data ?? ""} />
          </div>
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-[12px] text-fg-1">{data}</pre>
        )}
      </div>
    </div>
  );
}

/**
 * The team's files: the folders and files of one folder, newest version, with the way up; open one to read it, save it
 * to this computer, put files of this computer in, make a folder, delete what the person may write.
 */
export function Files({ desk }: { desk: Desk }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const space = desk.space.login;
  const [folder, setFolder] = useState("");
  const [open_, setOpen] = useState<string | null>(null);
  const key = ["team", "files", space, folder];
  const { data: lib, isPending, error } = useQuery({ queryKey: key, queryFn: () => teamApi.files(space, folder || undefined) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["team", "files", space] });
  const fail = (e: unknown) => toast.error(String((e as Error).message ?? e));
  const inFolder = (name: string) => (folder ? `${folder}/${name}` : name);
  const writable = (name: string) => desk.me.person && !lib?.readonly.includes(name);

  const upload = useMutation({
    mutationFn: async () => {
      const picked = await open({ multiple: true, directory: false });
      const files = !picked ? [] : Array.isArray(picked) ? picked : [picked];
      let base = lib?.sha ?? "";
      for (const file of files) {
        const done = await teamApi.filePut(space, inFolder(leaf(file)), file, base);
        base = (done as { sha?: string } | null)?.sha ?? base;
      }
      return files.length;
    },
    onSuccess: (n) => {
      if (n) toast.success(t("team.files.uploaded", { count: n }));
      refresh();
    },
    onError: fail,
  });
  const mkdir = useMutation({
    mutationFn: (name: string) => teamApi.fileWrite(space, { folder: inFolder(name), base: lib?.sha ?? "" }),
    onSuccess: refresh,
    onError: fail,
  });
  const [naming, setNaming] = useState(false);
  const [doomed, setDoomed] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (name: string) => teamApi.fileWrite(space, { name, remove: true, base: lib?.sha ?? "" }),
    onSuccess: () => {
      setOpen(null);
      refresh();
    },
    onError: fail,
  });
  const saveFile = async (name: string) => {
    if (!lib?.sha) return;
    const to = await save({ defaultPath: leaf(name) });
    if (!to) return;
    try {
      await teamApi.fileSave(space, name, lib.sha, to);
      toast.success(t("team.files.saved"));
    } catch (e) {
      fail(e);
    }
  };

  const crumbs = folder ? folder.split("/") : [];
  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex w-[380px] shrink-0 flex-col border-e border-border" aria-label={t("team.files.title")}>
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
          <nav className="flex min-w-0 flex-1 items-center gap-0.5 text-[13px]" aria-label={t("team.files.path")}>
            <button type="button" className="rounded px-1.5 py-0.5 text-fg-2 hover:bg-subtle" onClick={() => setFolder("")}>
              {t("team.files.title")}
            </button>
            {crumbs.map((c, i) => (
              <span key={i} className="flex min-w-0 items-center gap-0.5">
                <ChevronRight className="h-3 w-3 shrink-0 text-fg-3" />
                <button
                  type="button"
                  className="truncate rounded px-1.5 py-0.5 text-fg-2 hover:bg-subtle"
                  onClick={() => setFolder(crumbs.slice(0, i + 1).join("/"))}
                >
                  {c}
                </button>
              </span>
            ))}
          </nav>
          {desk.me.person && !desk.space.stopped && (
            <>
              <Button
                variant="quiet"
                size="icon-compact"
                title={t("team.files.newFolder")}
                aria-label={t("team.files.newFolder")}
                onClick={() => setNaming(true)}
              >
                <FolderPlus className="h-4 w-4" />
              </Button>
              <Button variant="neutral" size="compact" disabled={upload.isPending} onClick={() => upload.mutate()}>
                <Upload className="me-1 h-3.5 w-3.5" />
                {t("team.files.upload")}
              </Button>
            </>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {isPending && <Meta className="p-2">{t("team.loading")}</Meta>}
          {error && <p className="p-2 text-body text-danger">{String((error as Error).message)}</p>}
          {lib && !lib.folders.length && !lib.files.length && <Meta className="p-2">{t("team.files.empty")}</Meta>}
          <ul>
            {lib?.folders.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  onClick={() => {
                    setFolder(f);
                    setOpen(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-body text-fg-1 hover:bg-subtle"
                >
                  <Folder className="h-4 w-4 shrink-0 text-fg-3" />
                  <span className="truncate">{leaf(f)}</span>
                </button>
              </li>
            ))}
            {lib?.files.map((f) => (
              <li key={f.name} className="group flex items-center">
                <button
                  type="button"
                  onClick={() => setOpen(f.name)}
                  aria-current={open_ === f.name ? "true" : undefined}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-body",
                    open_ === f.name ? "bg-subtle text-fg-1" : "text-fg-1 hover:bg-subtle/70",
                  )}
                >
                  <FileText className="h-4 w-4 shrink-0 text-fg-3" />
                  <span className="min-w-0 flex-1 truncate">{leaf(f.name)}</span>
                  <span className="shrink-0 text-[11px] text-fg-3">{size(f.size)}</span>
                </button>
                {writable(f.name) && (
                  <Button
                    variant="quiet"
                    size="icon-compact"
                    className="invisible group-hover:visible"
                    aria-label={t("team.files.delete", { name: leaf(f.name) })}
                    onClick={() => setDoomed(f.name)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
        {lib?.context && <Meta className="border-t border-border px-4 py-2">{lib.context}</Meta>}
      </section>
      {open_ && lib?.sha ? (
        <Preview key={open_} space={space} name={open_} sha={lib.sha} onSave={() => saveFile(open_)} />
      ) : (
        <Meta className="p-6">{t("team.files.pick")}</Meta>
      )}
      <AskText
        open={naming}
        title={t("team.files.folderName")}
        max={80}
        confirm={t("team.files.newFolder")}
        onCancel={() => setNaming(false)}
        onAnswer={(name) => {
          setNaming(false);
          mkdir.mutate(name);
        }}
      />
      <ConfirmDialog
        isOpen={doomed !== null}
        title={t("team.files.delete", { name: leaf(doomed ?? "") })}
        message={t("team.files.confirmDelete", { name: leaf(doomed ?? "") })}
        pending={remove.isPending}
        onCancel={() => setDoomed(null)}
        onConfirm={() => {
          if (doomed) remove.mutate(doomed, { onSettled: () => setDoomed(null) });
        }}
      />
    </div>
  );
}
