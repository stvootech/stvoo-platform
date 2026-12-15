"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { STANDARD_MODAL_WIDTH, COMPACT_MODAL_WIDTH } from "./modal";
import { Button } from "./button";
import { cn } from "./cn";

const ModalDepth = createContext(0);
const active: object[] = [];
let originalOverflow = "";
export type FormModalProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  open?: boolean;
  busy?: boolean;
  nested?: boolean;
  size?: "standard" | "compact" | "small" | "medium" | "full";
  dismissOnBackdrop?: boolean;
};

export function FormModal({ open = true, ...props }: FormModalProps) {
  return open ? <ModalSurface {...props} /> : null;
}

function ModalSurface({ title, subtitle, children, onClose, busy = false, nested = false, size = "standard", dismissOnBackdrop = false }: Omit<FormModalProps, "open">) {
  const depth = Math.max(useContext(ModalDepth), nested ? 1 : 0);
  const titleId = useId();
  const dialog = useRef<HTMLElement>(null);
  const token = useRef({});
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted) return;
    const previous = document.activeElement;
    if (!active.length) { originalOverflow = document.body.style.overflow; document.body.style.overflow = "hidden"; }
    const current = token.current;
    active.push(current);
    const fields = Array.from(dialog.current?.querySelectorAll<HTMLElement>(
      '[data-modal-initial-focus]:not([disabled]), input:not([disabled]):not([readonly]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]):not([readonly]), button[data-crm-date-picker]:not([disabled])'
    ) || []).filter(element => element.tabIndex >= 0 && element.getClientRects().length);
    const initial = fields.find(element => element.hasAttribute('data-modal-initial-focus')) ?? fields[0] ?? dialog.current;
    initial?.focus({ preventScroll: true });
    return () => {
      const wasTop = active[active.length - 1] === current;
      const index = active.indexOf(current);
      if (index !== -1) active.splice(index, 1);
      if (!active.length) document.body.style.overflow = originalOverflow;
      if (wasTop && previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [mounted]);
  if (!mounted) return null;
  const full = size === "full";
  const width = size === "compact" ? COMPACT_MODAL_WIDTH : size === "small" ? "sm:max-w-sm" : size === "medium" ? "sm:max-w-md" : STANDARD_MODAL_WIDTH;
  return createPortal(<ModalDepth.Provider value={depth + 1}>
    <div data-shared-modal className={cn("fixed inset-0 m-0 grid", full ? "bg-slate-50" : "place-items-end bg-slate-950/30 p-0 backdrop-blur-sm sm:place-items-center sm:p-4")}
      style={{ zIndex: 140 + depth * 10 }}
      onClick={event => { if (event.target === event.currentTarget && dismissOnBackdrop && !busy && active[active.length - 1] === token.current) onClose(); }}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        onKeyDown={event => {
          if (active[active.length - 1] !== token.current || event.defaultPrevented) return;
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }
          if (event.key !== "Tab") return;
          const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]') || []).filter(element => element.tabIndex >= 0 && element.getClientRects().length);
          const first = controls[0], last = controls[controls.length - 1];
          if (!first) { event.preventDefault(); return; }
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
        }}
        className={cn("flex w-full min-w-0 flex-col text-left text-slate-950", full ? "h-[100dvh] overflow-hidden bg-slate-50" : "max-h-[92dvh] overflow-hidden rounded-t-2xl bg-white shadow-soft sm:rounded-2xl", !full && width)}>
        <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-0 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0"><h2 id={titleId} className="text-lg font-semibold text-slate-950">{title}</h2>{subtitle && <div className="mt-1 text-sm font-normal leading-6 text-slate-500">{subtitle}</div>}</div>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </div>
        <div className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain", full ? "p-4 sm:p-6" : "p-5 sm:p-6")}>{children}</div>
      </section>
    </div>
  </ModalDepth.Provider>, document.body);
}

export function FormSubmitAction({ label, pending = false, disabled = false }: { label: string; pending?: boolean; disabled?: boolean }) {
  return <Button type="submit" className="w-full" disabled={pending || disabled}>{pending ? "Saving…" : label}</Button>;
}
