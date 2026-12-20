import { useEffect, useRef } from "react";

import { teamView, type ViewBounds } from "@/lib/api/team";

/** Whether the pages were opened since the app started or last signed out: they keep their place while it is */
let opened = false;

/** The pages went (the person signed out): the next time the tab shows, they open at its start again */
export function forgetView() {
  opened = false;
}

/**
 * What of the app's own lies over the pages now: a dialog, a menu, a popover. The pages are a webview above the
 * app's page, so they would hide it; while one is open over their part of the window, they are hidden instead.
 */
const OVER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]';

function overlaps(a: DOMRect, b: DOMRect) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom && b.width > 0 && b.height > 0;
}

function boundsOf(el: HTMLElement): ViewBounds {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

/**
 * The site's team space pages in the Team tab: a place in the page the app's webview of the site is laid over,
 * following it as the window and sidebar change, hidden while the tab is not showing or something of the app's is
 * over it. `start` is where the pages open the first time.
 */
export function SiteView({ start, onError }: { start: string; onError: (message: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const startRef = useRef(start);
  startRef.current = start;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    let shown = false;
    let frame = 0;
    const place = () => {
      frame = 0;
      if (!alive) return;
      const area = el.getBoundingClientRect();
      const covered = Array.from(document.querySelectorAll<HTMLElement>(OVER)).some(
        (o) => !el.contains(o) && overlaps(area, o.getBoundingClientRect()),
      );
      if (covered || area.width < 2 || area.height < 2) {
        if (shown) {
          shown = false;
          void teamView.hide().catch(() => undefined);
        }
        return;
      }
      const bounds = boundsOf(el);
      if (!shown) {
        shown = true;
        const path = opened ? undefined : startRef.current;
        teamView.show(bounds, path).then(
          () => (opened = true),
          (e) => {
            shown = false;
            errorRef.current(String((e as Error)?.message ?? e));
          },
        );
      } else {
        void teamView.bounds(bounds).catch(() => undefined);
      }
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    const sized = new ResizeObserver(soon);
    sized.observe(el);
    sized.observe(document.body);
    const changed = new MutationObserver(soon);
    changed.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "style", "class"] });
    window.addEventListener("resize", soon);
    return () => {
      alive = false;
      if (frame) cancelAnimationFrame(frame);
      sized.disconnect();
      changed.disconnect();
      window.removeEventListener("resize", soon);
      void teamView.hide().catch(() => undefined);
    };
  }, []);

  return <div ref={ref} className="min-h-0 flex-1" data-testid="team-site-view" />;
}
