import type { ReactNode } from "react";
import { cn } from "./cn";

const tones = {
  blue: "bg-brand-50 text-brand-700 ring-brand-100",
  cyan: "bg-cyan-50 text-cyan-700 ring-cyan-100",
  fuchsia: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-100",
  rose: "bg-rose-50 text-rose-700 ring-rose-100",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  amber: "bg-amber-50 text-amber-700 ring-amber-100",
  red: "bg-red-50 text-red-700 ring-red-100",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  violet: "bg-indigo-50 text-indigo-700 ring-indigo-100"
};

export function Badge({ children, tone = "slate", className }: { children: ReactNode; tone?: keyof typeof tones; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1", tones[tone], className)}>
      {children}
    </span>
  );
}
