"use client";

import { ChevronDown, Download, FileText, LoaderCircle, Sheet } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { localToday } from "@/lib/dates";
import { shownFilters } from "./filter-bar";
import { useWorkspace } from "./workspace";

const FORMATS = [
  { format: "pdf", label: "PDF", icon: FileText },
  { format: "csv", label: "CSV", icon: Sheet },
] as const;

async function download(format: string) {
  const response = await fetch(`/api/feedback/export?format=${format}&date=${localToday()}&${shownFilters()}`);
  if (!response.ok) return response.status === 404 ? "Nothing matches these filters." : "Couldn't export. Try again.";
  const name = response.headers.get("Content-Disposition")?.match(/filename\*=UTF-8''(.+)$/)?.[1];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = name ? decodeURIComponent(name) : `feedback.${format}`;
  link.click();
  // Safari still needs the address for a moment after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function ExportMenu({ disabled }: { disabled: boolean }) {
  const { notify } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector("button")?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  async function run(format: string) {
    close();
    setWorking(true);
    try {
      const problem = await download(format);
      if (problem) notify(problem);
    } catch {
      notify("Couldn't export. Try again.");
    } finally {
      setWorking(false);
    }
  }

  function onMenuKey(event: KeyboardEvent) {
    const items = [...menu.current!.querySelectorAll("button")];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: -1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items.at(next % items.length)!.focus();
    } else if (event.key === "Escape") {
      close();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        // Stays focusable while working, so keyboard users don't lose their place.
        disabled={disabled && !working}
        aria-disabled={working}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => !working && setOpen(!open)}
        className="btn btn-quiet aria-disabled:cursor-progress aria-disabled:opacity-60"
      >
        {working ? (
          <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden />
        ) : (
          <Download className="size-4" aria-hidden />
        )}
        <span aria-live="polite">{working ? "Exporting…" : "Export"}</span>
        <ChevronDown className="size-4" aria-hidden />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="Export as"
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-10 mt-1.5 grid min-w-full rounded-xl border border-line bg-white p-1 shadow-lift"
        >
          {FORMATS.map(({ format, label, icon: Icon }) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => run(format)}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold hover:bg-canvas focus-visible:-outline-offset-2"
            >
              <Icon className="size-4 text-muted" aria-hidden /> {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
