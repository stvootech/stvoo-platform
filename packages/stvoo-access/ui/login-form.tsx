"use client";

import { useLoginFlow } from "./auth-flows";

import { CheckboxField } from "@stvoo/ui/checkbox-field";
import { Eye, EyeOff, KeyRound, Loader2, LockKeyhole, Mail } from "lucide-react";
import { Button } from "@stvoo/ui/button";
import { Input } from "@stvoo/ui/input";
import { AuthPageCard } from "./auth-card";
export function LoginForm({ initialOtp = false, hasPendingOtp = false, otpReturnTo = '/', centralLoginUrl, recoveryUrl = '/forgot-password', signupAction }: { initialOtp?: boolean; hasPendingOtp?: boolean; otpReturnTo?: string; centralLoginUrl?: string; recoveryUrl?: string | null; signupAction?: () => void }) {
  const { otpMode, otpRequestsRemaining, error, notice, isPending, pendingLabel, slowRequest, showPassword, setShowPassword, onSubmit, resendOtp, centralError, backToSignIn } = useLoginFlow({ initialOtp, hasPendingOtp, otpReturnTo, centralLoginUrl });
  return (
    <AuthPageCard title={otpMode ? "Check your inbox." : undefined} description={otpMode ? "Enter the six-digit code sent to your email to finish signing in." : undefined}>
    {centralError && <p role="alert" className="auth-message auth-message-error">Sign-in expired or workspace access was unavailable. Please try again.</p>}
    <form onSubmit={onSubmit} className="auth-form mt-8 space-y-5" aria-busy={isPending}>
      {notice && <p role="status" className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700">{notice}</p>}

      {otpMode ? (
        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-700" htmlFor="otp">
            Login code
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              id="otp"
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]{6}"
              className="auth-otp-input pl-10 pr-24"
              placeholder="Enter 6-digit code"
              required
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute right-2 top-1/2 -translate-y-1/2 font-semibold text-brand-600 hover:text-brand-700"
              aria-label="Resend login code"
              disabled={isPending}
              onClick={resendOtp}
            >
              Resend
            </Button>
          </div>
          <p className="text-xs font-medium text-slate-500">
            Enter the code sent to your registered email.
            {otpRequestsRemaining !== null && ` ${otpRequestsRemaining} OTP request${otpRequestsRemaining === 1 ? "" : "s"} remaining.`}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700" htmlFor="email">
              Email or username
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <Input id="email" name="email" type="text" autoComplete="username" placeholder="you@company.com" className="pl-10" required />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="px-10"
                required
              />
              <button
                type="button"
                className="focus-ring absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <CheckboxField label="Remember me" name="remember" />
            {recoveryUrl && <a className="text-sm font-medium text-brand-600 hover:text-brand-700" href={recoveryUrl}>
              Forgot password?
            </a>}
          </div>
        </>
      )}

      {error && <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}

      <Button className="w-full" disabled={isPending}>
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {isPending ? pendingLabel : otpMode ? "Verify and sign in" : "Sign in to workspace"}
      </Button>
      {otpMode && (
        <div className="space-y-3 text-center">
          <button
            type="button"
            className="block w-full text-sm font-semibold text-slate-500 hover:text-slate-700"
            disabled={isPending}
            onClick={backToSignIn}
          >
            Back to sign in
          </button>
        </div>
      )}
    </form>
    {signupAction && !otpMode && <Button type="button" variant="ghost" className="mt-2" onClick={signupAction}>Create a studio</Button>}
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {isPending ? slowRequest ? 'This is taking longer than usual. Please keep this page open while sign-in finishes.' : pendingLabel : ''}
    </p>
    </AuthPageCard>
  );
}
