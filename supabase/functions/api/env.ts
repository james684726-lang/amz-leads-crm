// All secrets are read from Supabase Edge Function secrets – never hard-coded.
const need = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing secret ${k}. Set it with: supabase secrets set ${k}=...`);
  return v;
};
const opt = (k: string, d = "") => Deno.env.get(k) || d;

export const env = {
  supabaseUrl: () => need("SUPABASE_URL"),
  anonKey: () => need("SUPABASE_ANON_KEY"),
  serviceKey: () => need("SUPABASE_SERVICE_ROLE_KEY"),
  googleClientId: () => need("GOOGLE_CLIENT_ID"),
  googleClientSecret: () => need("GOOGLE_CLIENT_SECRET"),
  tallySecret: () => opt("TALLY_SIGNING_SECRET"),
  siteUrl: () => opt("SITE_URL", "https://crm.theamzleads.com").replace(/\/$/, ""),
  calendarAccount: () => opt("CALENDAR_ACCOUNT", "discoverymeetingcall@gmail.com").toLowerCase(),
  internalDomain: () => opt("INTERNAL_DOMAIN", "theamzleads.com").toLowerCase(),
};
