// AMZ Leads CRM – backend API (Hono on Supabase Edge Functions)
//
// Routes (all under https://<project>.supabase.co/functions/v1/api):
//   GET    /health
//   POST   /tally                 Tally webhook (signed, no login)
//   GET    /google/status         is Google connected?          (owner/admin)
//   POST   /google/auth-url       start Google OAuth             (owner)
//   GET    /google/callback       Google OAuth redirect          (signed state, no login)
//   GET    /calendar/events       next N days + sync bookings    (any signed-in user)
//   POST   /gmail/send            send an email via Gmail        (owner/admin/agent)
//   POST   /users/invite          invite a user with a role      (owner)
//   POST   /users/create          create a user with a password  (owner, no email verification)
//   POST   /users/:id/password    set a user's password          (owner)
//   DELETE /users/:id             remove a user                  (owner)

import { Hono, type Context, type Next } from "hono";
import { cors } from "hono/cors";
import { env } from "./env.ts";
import { adminClient, b64url, easternParts, easternToday, fromB64url, hmacBase64, monthName, safeEqual, userClient, type Role } from "./helpers.ts";
import { buildEmail, exchangeCode, getAccessToken, GOOGLE_SCOPES, redirectUri } from "./google.ts";

type Vars = { Variables: { userId: string; email: string; role: Role; jwt: string } };

const app = new Hono<Vars>().basePath("/api");

app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return origin;
      try {
        const host = new URL(origin).hostname;
        if (origin === env.siteUrl() || host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app")) return origin;
      } catch { /* invalid origin */ }
      return null;
    },
    allowHeaders: ["authorization", "apikey", "content-type", "x-client-info"],
    allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
  }),
);

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: err.message || "Server error" }, 500);
});

/* --------------------------- auth middleware --------------------------- */

/** Signed-in user + their role's permissions. `check` decides access. */
function guard(check: (role: string, perms: Perms) => boolean) {
  return async (c: Context<Vars>, next: Next) => {
    const jwt = (c.req.header("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return c.json({ error: "Please sign in" }, 401);
    const admin = adminClient();
    const { data, error } = await admin.auth.getUser(jwt);
    if (error || !data.user) return c.json({ error: "Your session has expired – please sign in again" }, 401);
    const { data: profile } = await admin.from("profiles").select("role").eq("user_id", data.user.id).maybeSingle();
    const role = profile?.role as Role | undefined;
    if (!role) return c.json({ error: "You don't have a CRM profile" }, 403);
    const { data: roleRow } = await admin.from("roles").select("permissions").eq("name", role).maybeSingle();
    const perms = ((roleRow?.permissions as Perms) || {}) as Perms;
    if (!check(role, perms)) return c.json({ error: "You don't have permission to do this" }, 403);
    c.set("userId", data.user.id);
    c.set("email", data.user.email || "");
    c.set("role", role);
    c.set("jwt", jwt);
    await next();
  };
}
type Perms = Record<string, { view?: boolean; edit?: boolean; delete?: boolean }>;
const ownerOnly = () => guard((role) => role === "owner");
const requirePerm = (section: string, action: "view" | "edit" | "delete") =>
  guard((role, perms) => role === "owner" || !!perms?.[section]?.[action]);

app.get("/health", (c) => c.json({ ok: true, time: new Date().toISOString() }));

/* ------------------------------- Google -------------------------------- */

app.get("/google/status", requirePerm("settings", "view"), async (c) => {
  const { data } = await adminClient().from("google_tokens").select("account_email, refresh_token").eq("id", "default").maybeSingle();
  return c.json({ connected: !!data?.refresh_token, account: data?.account_email || undefined });
});

app.post("/google/auth-url", ownerOnly(), async (c) => {
  const { return_to } = await c.req.json().catch(() => ({ return_to: "" }));
  const payload = b64url(JSON.stringify({ uid: c.get("userId"), r: String(return_to || ""), exp: Date.now() + 10 * 60_000 }));
  const sig = (await hmacBase64(env.googleClientSecret(), payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.googleClientId(),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    login_hint: env.calendarAccount(),
    state: `${payload}.${sig}`,
  }).toString();
  return c.json({ url: url.toString() });
});

/** Only send people back to our own site */
function safeReturn(r: string) {
  try {
    const u = new URL(r);
    const site = new URL(env.siteUrl());
    if (u.origin === site.origin || ["localhost", "127.0.0.1"].includes(u.hostname) || u.hostname.endsWith(".vercel.app")) return u;
  } catch { /* fall through */ }
  return new URL(env.siteUrl() + "/settings");
}

app.get("/google/callback", async (c) => {
  const state = c.req.query("state") || "";
  const [payload, sig] = state.split(".");
  let back = new URL(env.siteUrl() + "/settings");
  const fail = (reason: string) => {
    back.searchParams.set("google", "error");
    back.searchParams.set("reason", reason);
    return c.redirect(back.toString());
  };
  if (!payload || !sig) return fail("bad state");
  const expected = (await hmacBase64(env.googleClientSecret(), payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (!safeEqual(sig, expected)) return fail("bad state");
  const st = JSON.parse(fromB64url(payload)) as { uid: string; r: string; exp: number };
  back = safeReturn(st.r);
  if (Date.now() > st.exp) return fail("link expired, try again");
  if (c.req.query("error")) return fail(c.req.query("error")!);

  const admin = adminClient();
  const { data: prof } = await admin.from("profiles").select("role").eq("user_id", st.uid).maybeSingle();
  if (prof?.role !== "owner") return fail("only the owner can connect Google");

  const tok = await exchangeCode(c.req.query("code") || "");
  const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json());
  const { data: existing } = await admin.from("google_tokens").select("refresh_token").eq("id", "default").maybeSingle();
  const refresh = tok.refresh_token || existing?.refresh_token;
  if (!refresh) return fail("Google did not return a refresh token – remove the app's access in your Google account and try again");
  await admin.from("google_tokens").upsert({
    id: "default",
    account_email: info.email || null,
    refresh_token: refresh,
    access_token: tok.access_token,
    expires_at: new Date(Date.now() + tok.expires_in * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  });
  back.searchParams.set("google", "connected");
  return c.redirect(back.toString());
});

/* ------------------------------- Calendar ------------------------------ */

interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  htmlLink: string;
  hangoutLink?: string;
  location?: string;
  description?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  organizer?: { email?: string };
  attendees?: { email: string; displayName?: string; responseStatus: string; self?: boolean; organizer?: boolean }[];
  conferenceData?: { entryPoints?: { entryPointType: string; uri: string }[] };
}

function joinUrl(ev: GEvent): string | null {
  const video = ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === "video")?.uri;
  if (video) return video;
  if (ev.hangoutLink) return ev.hangoutLink;
  const m = `${ev.location || ""} ${ev.description || ""}`.match(/https:\/\/[^\s"<>]*(zoom\.us|meet\.google\.com|teams\.microsoft\.com)[^\s"<>]*/i);
  return m ? m[0] : null;
}

app.get("/calendar/events", requirePerm("calendar", "view"), async (c) => {
  const admin = adminClient();
  const auth = await getAccessToken(admin);
  if (!auth) return c.json({ connected: false, events: [] });

  const days = Math.min(31, Math.max(1, Number(c.req.query("days") || 14)));
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 1); // include all of "today" in US time zones
  const end = new Date(Date.now() + days * 86_400_000);
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.search = new URLSearchParams({
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  }).toString();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${auth.token}` } });
  const j = await res.json();
  if (!res.ok) return c.json({ error: `Google Calendar: ${j.error?.message || res.status}` }, 502);

  const me = (auth.account || env.calendarAccount()).toLowerCase();
  const internal = env.internalDomain();
  const isExternal = (email: string) => {
    const e = email.toLowerCase();
    return e !== me && e !== env.calendarAccount() && !e.endsWith("@" + internal) && !e.endsWith("calendar.google.com");
  };

  const raw = ((j.items || []) as GEvent[]).filter((e) => e.status !== "cancelled");
  const events = raw
    .map((e) => ({
      id: e.id,
      summary: e.summary || "",
      start: e.start.dateTime || e.start.date || "",
      end: e.end.dateTime || e.end.date || "",
      allDay: !e.start.dateTime,
      htmlLink: e.htmlLink,
      joinUrl: joinUrl(e),
      guests: (e.attendees || [])
        .filter((a) => isExternal(a.email))
        .map((a) => ({ email: a.email.toLowerCase(), name: a.displayName, response: a.responseStatus })),
    }))
    .filter((e) => new Date(e.end).getTime() >= Date.now() - 12 * 3_600_000);

  // New bookings → create or update leads in "Meetings"
  let synced = 0;
  const today = easternToday();
  for (const ev of events) {
    if (ev.allDay) continue;
    const { date, time } = easternParts(ev.start);
    if (date < today) continue;
    for (const g of ev.guests) {
      const { data: lead } = await admin
        .from("leads")
        .select("id, stage, meeting_date, meeting_time")
        .eq("email_lower", g.email)
        .order("created_at")
        .limit(1)
        .maybeSingle();
      if (lead) {
        if (lead.meeting_date === date && lead.meeting_time === time) continue;
        const patch: Record<string, unknown> = { meeting_date: date, meeting_time: time, time_zone: "Eastern", month: monthName(date) };
        if (["New", "Contacted"].includes(lead.stage)) patch.stage = "Meeting set";
        await admin.from("leads").update(patch).eq("id", lead.id);
        await admin.from("activities").insert({ lead_id: lead.id, kind: "Note", note: `Meeting booked on Google Calendar: ${ev.summary} · ${date} ${time} Eastern`, user_name: "Calendar sync" });
      } else {
        const { data: created } = await admin
          .from("leads")
          .insert({
            name: g.name || g.email.split("@")[0],
            email: g.email,
            stage: "Meeting set",
            meeting_date: date,
            meeting_time: time,
            time_zone: "Eastern",
            month: monthName(date),
            created_date: today,
            notes: `Booked via Google Calendar: ${ev.summary}`,
          })
          .select("id")
          .single();
        if (created) await admin.from("activities").insert({ lead_id: created.id, kind: "Note", note: `New booking from Google Calendar: ${ev.summary}`, user_name: "Calendar sync" });
      }
      synced++;
    }
  }

  return c.json({ connected: true, account: auth.account, events, synced });
});

/* --------------------------------- Gmail -------------------------------- */

app.post("/gmail/send", requirePerm("leads", "edit"), async (c) => {
  const { to, subject, body, lead_id } = await c.req.json();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to).trim())) return c.json({ error: "Enter a valid email address" }, 400);
  if (!subject || !body) return c.json({ error: "Subject and message are required" }, 400);

  // The sender must be allowed to see this lead (RLS check as the user)
  if (lead_id) {
    const { data } = await userClient(c.get("jwt")).from("leads").select("id").eq("id", lead_id).maybeSingle();
    if (!data) return c.json({ error: "Lead not found" }, 404);
  }
  const admin = adminClient();
  const auth = await getAccessToken(admin);
  if (!auth) return c.json({ error: "Gmail is not connected – ask the owner to connect Google in Settings" }, 400);

  const raw = buildEmail(`AMZ Leads <${auth.account}>`, String(to), String(subject), String(body));
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  const j = await res.json();
  if (!res.ok) return c.json({ error: `Gmail: ${j.error?.message || res.status}` }, 502);
  return c.json({ ok: true, id: j.id });
});

/* --------------------------------- Users -------------------------------- */

async function validRole(role: unknown) {
  if (typeof role !== "string" || !role) return false;
  const { data } = await adminClient().from("roles").select("name").eq("name", role).maybeSingle();
  return !!data;
}

/** Make sure the profile has exactly the chosen role and agent name */
async function setProfile(id: string, email: string | undefined, full_name: string, role: string, agent_name: string) {
  const { error } = await adminClient()
    .from("profiles")
    .upsert({ user_id: id, email: email || null, full_name: full_name || null, role, agent_name: agent_name || null });
  if (error) throw new Error(error.message);
}

app.post("/users/invite", ownerOnly(), async (c) => {
  const { email, full_name = "", role, agent_name = "" } = await c.req.json();
  if (!email) return c.json({ error: "Email is required" }, 400);
  if (!(await validRole(role))) return c.json({ error: "Invalid role" }, 400);
  const { data, error } = await adminClient().auth.admin.inviteUserByEmail(String(email).trim(), {
    data: { full_name, role, agent_name },
    redirectTo: `${env.siteUrl()}/auth/set-password`,
  });
  if (error) return c.json({ error: error.message }, 400);
  await setProfile(data.user.id, data.user.email, full_name, role, agent_name);
  return c.json({ ok: true, user_id: data.user.id });
});

/** Create a ready-to-use account with a password – no verification email. */
app.post("/users/create", ownerOnly(), async (c) => {
  const { email, password, full_name = "", role, agent_name = "" } = await c.req.json();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) return c.json({ error: "Enter a valid email" }, 400);
  if (!password || String(password).length < 8) return c.json({ error: "Password must be at least 8 characters" }, 400);
  if (!(await validRole(role))) return c.json({ error: "Invalid role" }, 400);
  const { data, error } = await adminClient().auth.admin.createUser({
    email: String(email).trim(),
    password: String(password),
    email_confirm: true,
    user_metadata: { full_name, role, agent_name },
  });
  if (error) return c.json({ error: /already/i.test(error.message) ? "A user with this email already exists" : error.message }, 400);
  await setProfile(data.user.id, data.user.email, full_name, role, agent_name);
  return c.json({ ok: true, user_id: data.user.id });
});

/** Owner sets a new password for any user */
app.post("/users/:id/password", ownerOnly(), async (c) => {
  const id = c.req.param("id") || "";
  const { password } = await c.req.json();
  if (!password || String(password).length < 8) return c.json({ error: "Password must be at least 8 characters" }, 400);
  const { error } = await adminClient().auth.admin.updateUserById(id, { password: String(password), email_confirm: true });
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ ok: true });
});

app.delete("/users/:id", ownerOnly(), async (c) => {
  const id = c.req.param("id") || "";
  if (id === c.get("userId")) return c.json({ error: "You can't remove yourself" }, 400);
  const { error } = await adminClient().auth.admin.deleteUser(id);
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ ok: true });
});

/* ------------------------------ Tally webhook --------------------------- */

interface TallyField {
  key: string;
  label: string;
  type: string;
  value: unknown;
  options?: { id: string; text: string }[];
}

function fieldValue(f: TallyField): string {
  const v = f.value;
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) {
    return v
      .map((x) => (typeof x === "string" ? f.options?.find((o) => o.id === x)?.text ?? x : String(x)))
      .join(", ");
  }
  if (typeof v === "string" && f.options?.length) return f.options.find((o) => o.id === v)?.text ?? v;
  return String(v);
}

app.post("/tally", async (c) => {
  const raw = await c.req.text();
  const secret = env.tallySecret();
  if (secret) {
    const sig = c.req.header("tally-signature") || "";
    const expected = await hmacBase64(secret, raw);
    if (!safeEqual(sig, expected)) return c.json({ error: "Invalid signature" }, 401);
  } else {
    console.warn("TALLY_SIGNING_SECRET is not set – webhook signatures are NOT being checked");
  }

  const body = JSON.parse(raw);
  const fields: TallyField[] = body?.data?.fields || [];
  const get = (...needles: string[]) => {
    const f = fields.find((x) => needles.some((n) => x.label?.toLowerCase().includes(n)));
    return f ? fieldValue(f).trim() : "";
  };

  const status = get("status").toLowerCase();
  const meetingDate = get("meeting date").slice(0, 10);
  const closer = get("closer");
  const submitted = String(body?.data?.createdAt || body?.createdAt || new Date().toISOString());
  const createdDate = easternParts(submitted).date;

  const lead: Record<string, unknown> = {
    sdr: get("your name", "sdr"),
    name: get("client name") || get("name"),
    phone: get("phone"),
    email: get("email"),
    company: get("company"),
    meeting_date: meetingDate || null,
    meeting_time: get("meeting time") || null,
    time_zone: get("time zone", "timezone") || null,
    closer: closer && !/not decided/i.test(closer) ? closer : null,
    notes: get("notes"),
    created_date: createdDate,
    month: monthName(meetingDate || createdDate),
    stage: "New",
  };
  if (status.includes("not accepted")) Object.assign(lead, { stage: "Meeting set", meeting_status: "Not accepted" });
  else if (status.includes("accepted")) Object.assign(lead, { stage: "Meeting set", meeting_status: "Accepted" });
  else if (status.includes("call back")) Object.assign(lead, { stage: "New", next_step_type: "Call back", next_followup_date: meetingDate || createdDate });
  else if (status.includes("closed")) Object.assign(lead, { stage: "Won", meeting_status: "Closed" });

  const { data, error } = await adminClient().rpc("create_or_merge_lead", {
    p: lead,
    p_note: `Tally form: submitted again by ${lead.sdr || "an SDR"} (status: ${status || "n/a"})`,
  });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true, ...(data as object) });
});

Deno.serve(app.fetch);
