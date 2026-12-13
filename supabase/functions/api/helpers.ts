import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.ts";

export type Role = "owner" | "admin" | "agent" | "export";

export function adminClient(): SupabaseClient {
  return createClient(env.supabaseUrl(), env.serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}

/** A client that acts as the signed-in user, so Row Level Security applies. */
export function userClient(jwt: string): SupabaseClient {
  return createClient(env.supabaseUrl(), env.anonKey(), {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/* ------------------------------ crypto ------------------------------ */

const enc = new TextEncoder();

async function hmacKey(secret: string) {
  return await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
export async function hmacBase64(secret: string, data: string) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
export function b64url(s: string) {
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64url(s: string) {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return decodeURIComponent(escape(atob(pad)));
}
/** Constant-time string comparison */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/* ------------------------------ dates ------------------------------ */

/** Date + "h:mm AM" in US Eastern time */
export function easternParts(iso: string) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(d);
  return { date, time };
}
export function monthName(ymd: string) {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
export function easternToday() {
  return easternParts(new Date().toISOString()).date;
}
