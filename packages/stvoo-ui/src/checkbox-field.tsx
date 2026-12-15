"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";

export function CheckboxInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <input {...props} type="checkbox" className={cn("h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 accent-brand-600 focus:ring-brand-500", className)} />;
}

export function CheckboxField({ label, description, variant = "plain", className, onChange, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: string; description?: ReactNode; variant?: "plain" | "card" | "chip";
}) {
  const descriptionId = useId();
  const card = variant === "card";
  const stacked = card || Boolean(description);
  const [localChecked, setLocalChecked] = useState(Boolean(props.defaultChecked));
  const selected = props.checked ?? localChecked;
  return <label className={cn("!flex cursor-pointer gap-2 text-sm", stacked ? "items-start" : "items-center", variant !== "plain" ? `rounded-lg border px-3 py-2 ${selected ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600"}` : "font-medium text-slate-700", props.disabled && "cursor-not-allowed opacity-60", className)}>
    <CheckboxInput {...props} onChange={event => { setLocalChecked(event.target.checked); onChange?.(event); }} className={cn(stacked && "mt-1")} aria-describedby={description ? descriptionId : props["aria-describedby"]} />
    <span className="min-w-0">
      <span className={card ? "block text-sm font-semibold text-slate-950" : "block"}>{label}</span>
      {description && <span id={descriptionId} className="mt-1 block text-xs font-normal leading-4 text-slate-500">{description}</span>}
    </span>
  </label>;
}
