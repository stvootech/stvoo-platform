"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export const LOGIN_OTP_MARKER = "stvoo:login:otp";

/** Shared transport for login, OTP verify/resend/cancel, recovery and logout. */
export function postAuth(action: "login" | "logout" | "forgot-password" | "reset-password", payload: unknown, query?: URLSearchParams, fetcher: typeof fetch = fetch) {
  const suffix = query?.size ? `?${query.toString()}` : "";
  return fetcher(`/api/auth/${action}${suffix}`, {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
  });
}

export function getAuth(action: "workspaces" | "reset-password", query?: URLSearchParams, signal?: AbortSignal, fetcher: typeof fetch = fetch) {
  const suffix = query?.size ? `?${query.toString()}` : "";
  return fetcher(`/api/auth/${action}${suffix}`, { credentials: "same-origin", cache: "no-store", redirect: "error", signal });
}

export function authReturnPath(value: unknown, fallback = "/dashboard") {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !/[\\\u0000-\u001f]/.test(value) ? value : fallback;
}

export function authLoginDestination(value: unknown, centralLoginUrl?: string) {
  const local=authReturnPath(value,"");if(local)return local;
  if(typeof value!=="string"||!centralLoginUrl)return null;
  try {
    const target=new URL(value),central=new URL(centralLoginUrl);
    return target.origin===central.origin&&target.pathname==='/api/access/workspace-login'&&!target.username&&!target.password&&!target.hash?target.href:null;
  }catch{return null;}
}

/** Complete SSO via a one-use, proof-bound POST; no credentials in URLs. */
export function submitAuthHandoff(value: unknown, centralLoginUrl?:string, page:Document=document) {
  if(!value||typeof value!=='object'||!centralLoginUrl)throw new Error('Invalid sign-in continuation.');
  const handoff=value as Record<string,unknown>;
  if(typeof handoff.action!=='string'||typeof handoff.code!=='string'||typeof handoff.verifier!=='string'||!/^[-\w]{43}$/.test(handoff.code)||!/^[-\w]{43}$/.test(handoff.verifier))throw new Error('Invalid sign-in continuation.');
  const target=new URL(handoff.action),central=new URL(centralLoginUrl);
  if(target.origin!==central.origin||target.pathname!=='/api/access/workspace-session'||target.search||target.hash||target.username||target.password)throw new Error('Invalid sign-in continuation.');
  const form=page.createElement('form');form.method='POST';form.action=target.href;form.hidden=true;
  for(const name of ['code','verifier']){const input=page.createElement('input');input.type='hidden';input.name=name;input.value=handoff[name] as string;form.appendChild(input);}
  page.body.appendChild(form);form.submit();
}

/** Follow the server's logout handoff so host-only central cookies are cleared. */
export async function signOut(fetcher: typeof fetch = fetch, browser: Pick<Window, "location" | "sessionStorage"> = window) {
  const response = await postAuth("logout", {}, undefined, fetcher);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || "Unable to sign out. Please try again.");
  const destination = new URL(body?.redirectTo || "/", browser.location.origin);
  const localDevelopment = ["localhost", "127.0.0.1"].includes(destination.hostname) && ["localhost", "127.0.0.1"].includes(browser.location.hostname);
  if (destination.username || destination.password || (destination.protocol !== "https:" && !(destination.protocol === "http:" && (destination.origin === browser.location.origin || localDevelopment)))) throw new Error("Invalid sign-out destination.");
  try { browser.sessionStorage.removeItem(LOGIN_OTP_MARKER); } catch { /* Private browsing can disable storage. */ }
  browser.location.replace(destination.href);
}

export function useLoginFlow({ initialOtp = false, hasPendingOtp = false, otpReturnTo = '/', centralLoginUrl }: { initialOtp?: boolean; hasPendingOtp?: boolean; otpReturnTo?: string; centralLoginUrl?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [otpMode, setOtpMode] = useState(initialOtp);
  const [otpRequestsRemaining, setOtpRequestsRemaining] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<'request' | 'verify' | 'resend' | 'cancel' | 'opening' | null>(null);
  const [slowRequest, setSlowRequest] = useState(false);
  const busy = useRef(false);
  const navigating = useRef(false);
  const isPending = pendingAction !== null;
  // Explicit state also covers async requests in React 18, where transitions
  // do not remain pending across await. Lock immediately, before React renders.
  async function runAction(action: Exclude<typeof pendingAction, null>, task: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true; setPendingAction(action); setSlowRequest(false);
    try { await task(); }
    catch { setError('Unable to complete sign-in. Please try again.'); }
    finally { if (!navigating.current) { busy.current = false; setPendingAction(null); } }
  }
  function openingWorkspace() { navigating.current = true; setPendingAction('opening'); }
  useEffect(() => {
    setSlowRequest(false);
    if (!isPending) return;
    const timer = setTimeout(() => setSlowRequest(true), 8000);
    return () => clearTimeout(timer);
  }, [pendingAction]);
  const cleanup = useRef<Promise<void>>(Promise.resolve());
  const initialized = useRef(false);
  const returnTarget = useRef(otpReturnTo);
  const markerKey = LOGIN_OTP_MARKER;
  function allowedReturn(target: string) { return target === centralLoginUrl && centralLoginUrl ? centralLoginUrl : '/'; }
  function readMarker() { try { const value = sessionStorage.getItem(markerKey); return value ? allowedReturn(JSON.parse(value).returnTo) : null; } catch { return null; } }
  function clearMarker() { try { sessionStorage.removeItem(markerKey); } catch { /* Storage may be disabled. */ } }
  function clearOtpUrl() {
    const url = new URL(window.location.href); url.searchParams.delete('centralOtp'); url.searchParams.delete('message');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }
  function cancelChallenge() {
    cleanup.current = cleanup.current.then(async () => {
      await postAuth('login', { cancelOtp: true });
    }).catch(() => undefined);
    return cleanup.current;
  }
  function beginOtp(target: string) {
    returnTarget.current = allowedReturn(target);
    try { sessionStorage.setItem(markerKey, JSON.stringify({ returnTo: returnTarget.current })); } catch { /* Storage may be disabled. */ }
    clearOtpUrl(); setOtpMode(true);
  }
  async function endOtp(target: string, navigate: boolean) {
    clearMarker(); clearOtpUrl(); setOtpMode(false); setError(''); setNotice(''); setOtpRequestsRemaining(null);
    await cancelChallenge();
    if (navigate && allowedReturn(target) !== '/') window.location.replace(allowedReturn(target));
    else {
      const flow=new URLSearchParams();
      for(const key of ['tenantId','state','challenge']){const value=searchParams.get(key);if(value)flow.set(key,value);}
      router.replace('/'+(flow.size?'?'+flow.toString():''));
    }
  }
  useEffect(() => {
    if (initialized.current) return; initialized.current = true;
    const previous = readMarker();
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if ((navigation?.type === 'reload' || navigation?.type === 'back_forward') && (previous || initialOtp)) {
      void endOtp(previous || otpReturnTo, true); return;
    }
    if (initialOtp) {
      beginOtp(otpReturnTo);
      setNotice('A workspace login code has been sent to your email. Enter it to finish signing in.');
    } else {
      clearMarker(); if (hasPendingOtp) void cancelChallenge();
      const message = searchParams.get('message');
      if (message === 'password-set') setNotice('Password set successfully. Please sign in.');
      if (message === 'password-reset') setNotice('Password reset successfully. Please sign in.');
      if (searchParams.get('centralOtp') === '1') { clearOtpUrl(); setNotice('Your login code expired. Please sign in again.'); }
    }
  }, []);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      busy.current = false; navigating.current = false; setPendingAction(null);
      const previous = readMarker(); if (previous) void endOtp(previous, true);
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, [centralLoginUrl]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError("");
    setNotice("");
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const remember = formData.get("remember") === "on";
    const otp = String(formData.get("otp") ?? "").replace(/\D/g, "");

    void runAction(otpMode ? 'verify' : 'request', async () => {
      let response: Response;

      try {
        // A refresh/back cancellation must finish before a new challenge can be
        // issued, otherwise a late cleanup response could erase the new cookie.
        await cleanup.current;
        const flow = new URLSearchParams();
        for (const key of ['tenantId', 'state', 'challenge']) { const value = searchParams.get(key); if (value) flow.set(key, value); }
        response = await postAuth('login', otpMode ? { otp } : { email, password, remember }, flow);
      } catch {
        setError("Unable to reach the server. Please make sure the app is running and try again.");
        return;
      }

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error ?? "Login failed. Check your credentials.");
        if (payload?.otpExpired) { clearMarker(); setOtpMode(false); router.replace('/'); }
        if (typeof payload?.otpRequestsRemaining === "number") setOtpRequestsRemaining(payload.otpRequestsRemaining);
        return;
      }

      if (payload?.requiresOtp) {
        beginOtp(payload.otpReturnTo || '/');
        setOtpRequestsRemaining(typeof payload.otpRequestsRemaining === "number" ? payload.otpRequestsRemaining : null);
        setNotice(payload.message ?? "A login code has been sent to your email.");
        return;
      }

      clearMarker();
      if(payload?.handoff) {
        submitAuthHandoff(payload.handoff,centralLoginUrl); openingWorkspace();
        return;
      }
      const destination=authLoginDestination(payload?.redirectTo,centralLoginUrl);
      if (destination) {
        window.location.assign(destination); openingWorkspace(); return;
      }
      router.replace(authReturnPath(searchParams.get("next")));
      router.refresh();
      openingWorkspace();
    });
  }

  function resendOtp() {
    if (busy.current) return;
    setError("");
    setNotice("");

    void runAction('resend', async () => {
      let response: Response;

      try {
        response = await postAuth('login', { resendOtp: true });
      } catch {
        setError("Unable to reach the server. Please make sure the app is running and try again.");
        return;
      }

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error ?? "Unable to resend login code.");
        if (payload?.otpExpired) { clearMarker(); setOtpMode(false); router.replace('/'); }
        if (typeof payload?.otpRequestsRemaining === "number") setOtpRequestsRemaining(payload.otpRequestsRemaining);
        return;
      }

      setOtpRequestsRemaining(typeof payload?.otpRequestsRemaining === "number" ? payload.otpRequestsRemaining : otpRequestsRemaining);
      setNotice(payload?.message ?? "A new login code has been sent.");
    });
  }

  const pendingLabel = pendingAction === 'opening' ? 'Opening workspace…' : pendingAction === 'verify' ? 'Verifying code…' : pendingAction === 'resend' ? 'Resending code…' : pendingAction === 'cancel' ? 'Returning to sign in…' : 'Requesting login code…';
  return { otpMode, otpRequestsRemaining, error, notice, isPending, pendingLabel, slowRequest, showPassword, setShowPassword, onSubmit, resendOtp, centralError: searchParams.get("centralError") === "1", backToSignIn: () => { void runAction('cancel', async () => { await endOtp(returnTarget.current, true); }); } };
}
