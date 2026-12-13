import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.ts";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/gmail.send",
].join(" ");

export function redirectUri() {
  return `${env.supabaseUrl()}/functions/v1/api/google/callback`;
}

export async function exchangeCode(code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId(),
      client_secret: env.googleClientSecret(),
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error_description || j.error || "Token exchange failed");
  return j as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string };
}

/** Returns a valid access token for the connected Google account, refreshing it when needed. */
export async function getAccessToken(admin: SupabaseClient): Promise<{ token: string; account: string } | null> {
  const { data } = await admin.from("google_tokens").select("*").eq("id", "default").maybeSingle();
  if (!data?.refresh_token) return null;
  if (data.access_token && data.expires_at && new Date(data.expires_at).getTime() > Date.now() + 60_000) {
    return { token: data.access_token, account: data.account_email || "" };
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.googleClientId(),
      client_secret: env.googleClientSecret(),
      refresh_token: data.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`Google token refresh failed: ${j.error_description || j.error}. Reconnect Google in Settings.`);
  await admin
    .from("google_tokens")
    .update({ access_token: j.access_token, expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(), updated_at: new Date().toISOString() })
    .eq("id", "default");
  return { token: j.access_token, account: data.account_email || "" };
}

/** Builds a base64url RFC 2822 message for the Gmail API */
export function buildEmail(from: string, to: string, subject: string, body: string) {
  const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
  const subj = `=?UTF-8?B?${btoa(unescape(encodeURIComponent(clean(subject))))}?=`;
  const msg = [
    `From: ${clean(from)}`,
    `To: ${clean(to)}`,
    `Subject: ${subj}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    btoa(unescape(encodeURIComponent(body))).replace(/(.{76})/g, "$1\r\n"),
  ].join("\r\n");
  return btoa(msg).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
