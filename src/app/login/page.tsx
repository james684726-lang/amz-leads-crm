"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError(error.message);
    window.location.href = "/today";
  };

  const reset = async () => {
    if (!email) return setError("Type your email first, then click “Forgot password”.");
    const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/set-password` });
    if (error) setError(error.message);
    else setInfo("Check your inbox for a link to set a new password.");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-sand p-4">
      <form onSubmit={signIn} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div className="flex items-center gap-1.5 text-xl">
          <span className="font-bold text-olive">AMZ</span>
          <span className="font-semibold text-sage">Leads</span>
          <span className="rounded bg-olive px-1.5 py-0.5 text-[10px] font-semibold text-sand">CRM</span>
        </div>
        <div>
          <label className="label">Email</label>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label">Password</label>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        {info && <p className="text-sm text-ok">{info}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <button type="button" className="w-full text-xs text-muted underline" onClick={reset}>Forgot password</button>
      </form>
    </div>
  );
}
