"use client";

import { useEffect, useState } from "react";
import { useCRM } from "@/lib/store";
import { api } from "@/lib/api";
import { importBackup } from "@/lib/import";
import { TALLY_FORM_URL } from "@/lib/constants";
import { PageHeader, Section } from "@/components/ui";

export default function SettingsPage() {
  const { isManager, isOwner, can, toast, reload } = useCRM();
  const [google, setGoogle] = useState<{ connected: boolean; account?: string } | null>(null);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("google") === "connected") toast("Google account connected");
    if (params.get("google") === "error") toast(`Google connection failed: ${params.get("reason") || "unknown"}`, "error");
    api<{ connected: boolean; account?: string }>("/google/status")
      .then(setGoogle)
      .catch(() => setGoogle({ connected: false }));
  }, [toast]);

  if (!isManager) return <div className="card p-6 text-sm">Your role does not have access to settings.</div>;

  const connect = async () => {
    try {
      const { url } = await api<{ url: string }>("/google/auth-url", { method: "POST", body: JSON.stringify({ return_to: window.location.origin + "/settings" }) });
      window.location.href = url;
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const onFile = async (file: File) => {
    setBusy(true);
    setProgress("Reading file…");
    try {
      const json = JSON.parse(await file.text());
      const r = await importBackup(json, setProgress);
      setProgress(`Done: ${r.leads} leads and ${r.activities} activities imported, ${r.skipped} duplicates skipped.`);
      toast(`Imported ${r.leads} leads`);
      await reload();
    } catch (e) {
      setProgress(`Import stopped: ${(e as Error).message}`);
      toast("Import failed", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Settings & import" />

      <Section title="Google Calendar & Gmail">
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div>
            {google === null ? "Checking…" : google.connected ? (
              <>Connected as <b>{google.account}</b>. Calendar sync and “Send now” emails use this account.</>
            ) : (
              "Not connected. Connect the bookings inbox so the Calendar page and “Send now” emails work."
            )}
          </div>
          {isOwner && <button className="btn btn-primary" onClick={connect}>{google?.connected ? "Reconnect" : "Connect Google"}</button>}
        </div>
      </Section>

      <Section title="SDR lead form">
        <div className="card p-4 text-sm">
          SDRs submit leads at <a className="underline" href={TALLY_FORM_URL} target="_blank" rel="noreferrer">{TALLY_FORM_URL}</a>. New submissions arrive here automatically via the Tally webhook (see README).
        </div>
      </Section>

      {can("settings", "edit") && can("leads", "add") && (
        <Section title="Import backup from the old CRM">
          <div className="card space-y-3 p-4 text-sm">
            <p>Upload the JSON backup file. All leads and their activity history are added. Leads that already exist (same email or phone) are skipped.</p>
            <input type="file" accept="application/json,.json" disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            {progress && <p className="rounded bg-fill/60 px-3 py-2">{progress}</p>}
          </div>
        </Section>
      )}
    </div>
  );
}
