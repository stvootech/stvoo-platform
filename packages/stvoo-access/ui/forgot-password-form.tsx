"use client";

import { postAuth } from "./auth-flows";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { AuthPageCard } from "./auth-card";
import { Button } from "@stvoo/ui/button";
import { Input } from "@stvoo/ui/input";

export default function ForgotPasswordPage() {
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const identifier = String(new FormData(event.currentTarget).get("identifier") ?? "");
    startTransition(async () => {
      const response = await postAuth("forgot-password", { identifier });
      const payload = await response.json().catch(() => null);
      setMessage(response.ok ? payload?.message ?? "Request received." : payload?.error ?? "Unable to send reset email.");
    });
  }

  return (
    <AuthPageCard title="Let’s get you back in." description="Enter your email or username. We’ll send you a link to reset your password.">
      <form className="auth-form mt-8 space-y-5" onSubmit={submit} aria-busy={isPending}>
        <div className="space-y-2">
          <label htmlFor="recovery-identifier" className="text-sm font-medium text-slate-700">Email or username</label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input id="recovery-identifier" name="identifier" autoComplete="username" placeholder="you@company.com" className="pl-10" required />
          </div>
        </div>
        {message && <p role="status" className="auth-message">{message}</p>}
        <Button className="w-full" disabled={isPending}>{isPending ? "Sending..." : "Send reset email"}</Button>
        <Link className="auth-back-link" href="/">← Back to sign in</Link>
      </form>
    </AuthPageCard>
  );
}
