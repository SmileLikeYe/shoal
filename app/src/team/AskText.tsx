import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** One line of text asked in the app's own dialog (the webview's `prompt()` is not there on every system) */
export function AskText({
  open,
  title,
  initial = "",
  max = 120,
  allowEmpty = false,
  confirm,
  onAnswer,
  onCancel,
}: {
  open: boolean;
  title: string;
  initial?: string;
  max?: number;
  allowEmpty?: boolean;
  confirm?: string;
  onAnswer: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(initial);
  useEffect(() => {
    if (open) setText(initial);
  }, [open, initial]);
  const ready = allowEmpty || text.trim().length > 0;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-sm" zIndex="alert">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) onAnswer(text.trim());
          }}
        >
          <DialogHeader className="border-b-0 bg-transparent pb-0">
            <DialogTitle className="text-[15px] font-semibold">{title}</DialogTitle>
          </DialogHeader>
          <div className="px-6 pt-3">
            <input
              autoFocus
              aria-label={title}
              className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13px] text-fg-1 outline-none focus:border-action"
              value={text}
              maxLength={max}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <DialogFooter className="flex gap-2 border-t-0 bg-transparent pt-3 sm:justify-end">
            <Button type="button" variant="outline" onClick={onCancel}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!ready}>
              {confirm ?? t("common.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
