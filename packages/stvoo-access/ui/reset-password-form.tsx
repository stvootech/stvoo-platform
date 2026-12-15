"use client";

import { getAuth, postAuth } from "./auth-flows";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { AuthPageCard } from "./auth-card";
import { useAppBranding } from "./auth-card";
import { Button } from "@stvoo/ui/button";
import { Input } from "@stvoo/ui/input";

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [linkState, setLinkState] = useState<"checking" | "valid" | "invalid">("checking");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!token) {
      setLinkState("invalid");
      setMessage("Reset link has expired or is invalid.");
      return;
    }
    const controller = new AbortController();
    setLinkState("checking");
    getAuth("reset-password", new URLSearchParams({ token }), controller.signal)
      .then(async (response) => ({ response, payload: await response.json().catch(() => null) }))
      .then(({ response, payload }) => {
        if (controller.signal.aborted) return;
        setLinkState(response.ok ? "valid" : "invalid");
        setMessage(response.ok ? "" : payload?.error ?? "Reset link has expired or is invalid.");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLinkState("invalid");
        setMessage("Unable to validate this reset link.");
      });
    return () => controller.abort();
  }, [token]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    startTransition(async () => {
      const response = await postAuth("reset-password", { token, password });
      const payload = await response.json().catch(() => null);
      if (response.ok) {
        router.replace("/?message=password-set");
        router.refresh();
        return;
      }
      if (response.status === 400) setLinkState("invalid");
      setMessage(payload?.error ?? "Unable to reset password.");
    });
  }

  if (linkState === "checking") {
    return <p role="status" className="auth-message mt-8">Checking your reset link…</p>;
  }

  if (linkState === "invalid") {
    return (
      <div className="mt-8 space-y-4 text-center">
        <p role="alert" className="auth-message auth-message-error">{message || "Reset link has expired or is invalid."}</p>
        <Link className="block text-sm font-semibold text-brand-600 hover:text-brand-700" href="/forgot-password">Request a new reset link</Link>
        <Link className="auth-back-link" href="/">← Back to sign in</Link>
      </div>
    );
  }

  return (
    <form className="auth-form mt-8 space-y-5" onSubmit={submit} aria-busy={isPending}>
      <label className="block text-sm font-medium text-slate-700" htmlFor="new-password">New password</label>
      <div className="relative">
        <Input id="new-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} placeholder="At least 8 characters" className="pr-10" required />
        <button
          type="button"
          className="focus-ring absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
          onClick={() => setShowPassword((value) => !value)}
          aria-label={showPassword ? "Hide password" : "Show password"}
        >
          {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {message && <p role="alert" className="auth-message auth-message-error">{message}</p>}
      <Button className="w-full" disabled={isPending || !token}>{isPending ? "Saving..." : "Set password"}</Button>
      <Link className="auth-back-link" href="/">← Back to sign in</Link>
    </form>
  );
}

export default function ResetPasswordPage() {
  const branding = useAppBranding();
  return (
    <AuthPageCard title="A fresh start." description={<>Choose a new password for your {branding.name} account.</>}>
      <Suspense><ResetPasswordForm /></Suspense>
    </AuthPageCard>
  );
}
