"use client";

import { getAuth, signOut as signOutFlow } from "./auth-flows";

import { useEffect, useState } from "react";
import { AuthPageCard } from "./auth-card";
import { Button } from "@stvoo/ui/button";

type Workspace = { name: string; href: string };

export default function WorkspacesPage() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void getAuth('workspaces', undefined, controller.signal)
      .then(async response => {
        if (response.status === 401) { window.location.replace('/'); return; }
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load your workspaces.');
        if (!Array.isArray(data.workspaces)) throw new Error('Unable to load your workspaces.');
        setEmail(data.email); setWorkspaces(data.workspaces);
      }).catch(error => { if (!controller.signal.aborted) setError(error.message || 'Unable to load your workspaces.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  async function signOut() {
    setSigningOut(true); setError("");
    try {
      await signOutFlow();
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to sign out.'); setSigningOut(false); }
  }
  return <AuthPageCard title="Your workspaces" description={email || 'Choose where you want to work.'}>
    <div className="mt-8 space-y-4">
      {loading && <p role="status" className="auth-message">Loading your workspaces…</p>}
      {error && <p role="alert" className="auth-message auth-message-error">{error}</p>}
      {workspaces.map(workspace => <a key={workspace.href} href={workspace.href} className="block rounded-xl border border-slate-200 p-4 text-sm font-semibold text-brand-600 hover:bg-brand-50">{workspace.name}</a>)}
      {!loading && !error && workspaces.length === 0 && <p className="auth-message">No workspaces are available for this sign-in. Sign out and try your current workspace password, or contact your administrator.</p>}
      <Button className="w-full" disabled={signingOut} onClick={signOut}>{signingOut ? 'Signing out…' : 'Sign out'}</Button>
    </div>
  </AuthPageCard>;
}
