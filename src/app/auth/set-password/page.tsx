"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

/** Landing page for invite and password-reset emails. */
export default function SetPasswordPage() {
  const [password, setPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const sb = supabase();
    // Supabase puts the session in the URL; the client picks it up automatically.
    sb.auth.getSession().then(({ data }) => setReady(!!data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setReady(!!session));
    return () => sub.subscription.unsubscribe();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setMsg("Use at least 8 characters.");
    const { error } = await supabase().auth.updateUser({ password });
    if (error) return setMsg(error.message);
    window.location.href = "/today";
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-sand p-4">
      <form onSubmit={save} className="card w-full max-w-sm space-y-4 p-6">
        <h1 className="text-lg font-semibold">Choose your password</h1>
        {!ready && <p className="text-sm text-muted">Opening your invite link…</p>}
        <input className="input" type="password" placeholder="New password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
        {msg && <p className="text-sm text-bad">{msg}</p>}
        <button className="btn btn-primary w-full" disabled={!ready}>Save and continue</button>
      </form>
    </div>
  );
}
