# AMZ Leads CRM

A calm, minimal CRM for the AMZ Leads mortgage-marketing team.

| Part | Technology | Where it runs |
|---|---|---|
| Website (what people click on) | Next.js + TypeScript + Tailwind | **Vercel** |
| Database, logins, security, live updates | Supabase Postgres + Auth + Row Level Security + Realtime | **Supabase** |
| Backend API (Google Calendar, Gmail, inviting users, Tally webhook) | **Hono** running as a Supabase Edge Function called `api` | **Supabase** |

No passwords or keys are written in the code. They are typed into Supabase and Vercel settings only.

```
amz-leads-crm/
├── src/                         website (Next.js)
├── supabase/
│   ├── migrations/0001_init.sql tables + security rules + the 3 starting agents
│   ├── functions/api/           backend (Hono): index.ts, google.ts, helpers.ts, env.ts
│   └── config.toml
└── .env.example                 list of every setting you need
```

---

## Step-by-step setup (no coding needed)

Plan for about 45 minutes. Do the steps in order. Whenever a step says “copy”, paste the value into a notes file; you will need it later.

### 0. Accounts you need (all free to start)
- **GitHub**: https://github.com (stores the code)
- **Supabase**: https://supabase.com (database and backend)
- **Vercel**: https://vercel.com (website hosting). Sign up **with your GitHub account**.
- **Google Cloud**: https://console.cloud.google.com. Sign in as **discoverymeetingcall@gmail.com**.
- **Tally**: you already have the SDR form.
- On your computer: install **Node.js LTS** from https://nodejs.org. This gives you the `npx` command used below.

### 1. Create the Supabase project
1. Go to https://supabase.com/dashboard and click **New project**.
2. Name: `amz-leads-crm`. Choose a strong database password and save it in your notes. Region: **East US**.
3. Wait about 2 minutes until the project is ready.
4. Open **Project Settings → API** and copy these three values:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - **anon public** key
   - **Project ref**: the `abcd1234` part of the URL

### 2. Create the database (run the SQL)
1. In Supabase, open **SQL Editor → New query**.
2. Open the file `supabase/migrations/0001_init.sql`, copy **everything** in it, and paste it into the editor.
3. Click **Run**. You should see “Success. No rows returned”.
4. Do the same, one file at a time, for `0002_grants.sql`, `0003_fix_owner.sql` and `0004_custom_roles.sql` (all in `supabase/migrations`).

This creates the tables (`leads`, `activities`, `agents`, `profiles`), the security rules, live updates, and the agents Kevin Raymond, Leo and Peter.

### 3. Lock down sign-ups and set the site address
In Supabase, open **Authentication**:
1. **Sign In / Providers**: make sure **Email** is enabled, then turn **OFF** “Allow new users to sign up”. Only people you invite can get in.
2. **URL Configuration**:
   - **Site URL**: `https://crm.theamzleads.com`
   - **Redirect URLs**: add `https://crm.theamzleads.com/**` and `http://localhost:3000/**`

### 4. Create the owner user (you)
1. Open **Authentication → Users → Add user → Create new user**.
2. Enter your email and a strong password, and tick **Auto Confirm User**.
3. **The first user ever created automatically becomes the owner.** To check, run this in the SQL Editor:
   ```sql
   select email, role from public.profiles;
   ```
   If your role is not `owner`, run this, using your own email:
   ```sql
   update public.profiles set role = 'owner' where email = 'you@example.com';
   ```

### 5. Set up Google (Calendar and Gmail sending)
1. Go to https://console.cloud.google.com, signed in as **discoverymeetingcall@gmail.com**, and create a project named `AMZ Leads CRM`.
2. Open **APIs & Services → Library**, then search for and **Enable** both **Google Calendar API** and **Gmail API**.
3. Open **APIs & Services → OAuth consent screen**:
   - User type: **External**. App name: `AMZ Leads CRM`. Support email: your email.
   - Under **Test users**, add `discoverymeetingcall@gmail.com`. Later you can click **Publish app** so the connection never expires.
4. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized redirect URI**: `https://YOUR-PROJECT-REF.supabase.co/functions/v1/api/google/callback`
5. Copy the **Client ID** and **Client secret**.

### 6. Deploy the backend (Hono API) to Supabase
Open a terminal: PowerShell on Windows or Terminal on Mac. Go into the project folder and run these commands one at a time:

```powershell
npx supabase login
```
```powershell
npx supabase link --project-ref YOUR-PROJECT-REF
```

Next, create a file named `supabase/.env`. **Do not commit this file**; it is already ignored by git. Put these lines in it, filled with your values:

```
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
TALLY_SIGNING_SECRET=fill-in-at-step-10
SITE_URL=https://crm.theamzleads.com
CALENDAR_ACCOUNT=discoverymeetingcall@gmail.com
INTERNAL_DOMAIN=theamzleads.com
```

Then upload the secrets and deploy:

```powershell
npx supabase secrets set --env-file supabase/.env
```
```powershell
npx supabase functions deploy api --no-verify-jwt
```

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to the function automatically. The service-role key never reaches the browser or Vercel.

`--no-verify-jwt` is needed because Google and Tally call the API without a CRM login. Every private route still checks your login itself, and the Tally route checks Tally's signature.

To check that it works, open `https://YOUR-PROJECT-REF.supabase.co/functions/v1/api/health` in a browser. It should show `{"ok":true,...}`.

### 7. Put the code on GitHub (private)
1. On GitHub, click **New repository**. Name it `amz-leads-crm`, choose **Private**, and do **not** add a README.
2. In the project folder, run:
   ```powershell
   git remote add origin https://github.com/YOUR-USERNAME/amz-leads-crm.git
   ```
   ```powershell
   git push -u origin main
   ```

### 8. Deploy the website to Vercel
1. Go to https://vercel.com/new and import the `amz-leads-crm` repository.
2. Before clicking Deploy, open **Environment Variables** and add:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | your Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your anon public key |
| `NEXT_PUBLIC_TALLY_FORM_URL` | `https://tally.so/r/jeBGVx` |
| `NEXT_PUBLIC_CALENDAR_ACCOUNT` | `discoverymeetingcall@gmail.com` |
| `NEXT_PUBLIC_INTERNAL_DOMAIN` | `theamzleads.com` |

3. Click **Deploy** and wait about 2 minutes.

### 9. Connect the domain crm.theamzleads.com
1. In Vercel, open your project, then **Settings → Domains → Add**, and type `crm.theamzleads.com`.
2. Vercel shows a DNS record. Go to the company that manages `theamzleads.com` (GoDaddy, Namecheap, Cloudflare, …) and add:
   - Type **CNAME**, Name/Host **crm**, Value **cname.vercel-dns.com**
3. Wait 5–30 minutes until Vercel shows **Valid Configuration**. The HTTPS certificate is set up automatically.
4. Open https://crm.theamzleads.com and sign in with the owner account from step 4.
5. Open **Settings & import → Connect Google** and approve with **discoverymeetingcall@gmail.com**. The Calendar page and the “Send now” email button now work.

### 10. Connect the Tally SDR form
1. In Tally, open the form `jeBGVx`, then **Integrations → Webhooks → Connect**.
2. Endpoint URL: `https://YOUR-PROJECT-REF.supabase.co/functions/v1/api/tally`
3. Turn on **Signing secret**, then copy the secret Tally shows.
4. Save it in Supabase:
   ```powershell
   npx supabase secrets set TALLY_SIGNING_SECRET=paste-the-secret-here
   ```
5. Submit a test lead in the form. It appears in the CRM within seconds.

The form's question labels must contain these words. Your current form already matches: **Your name**, **Client name**, **Phone**, **Email**, **Company**, **Status**, **Meeting date**, **Meeting time**, **Time zone**, **Closer**, **Notes**.

What each Status becomes in the CRM:

| Tally Status | CRM stage | Meeting status |
|---|---|---|
| Meeting accepted | Meeting set | Accepted (green) |
| Meeting not accepted | Meeting set | Not accepted (amber) |
| Call back | New, next step “Call back” | – |
| New lead | New | – |
| Closed | Won | Closed (purple) |

If the email or phone number already exists in the CRM, no new lead is created. A note is added to the existing lead instead. SDRs never need a login and never see the lead list.

### 11. Import the backup from the old CRM
1. Sign in as the owner and open **Settings & import**.
2. Under **Import backup from the old CRM**, choose the `.json` backup file.
3. Wait for “Done”. Leads whose email or phone already exist are skipped. Activity history is imported with the leads.

The importer accepts `{ "leads": [...], "activities": [...] }`, a plain list of leads, or leads that each carry their own `activities` list. It understands both `camelCase` and `snake_case` field names.

### 12. Add the team, roles and permissions
Open **Users & roles** (owner only).
- **Users tab:** choose **Create with password (no email verification)** to make a ready-to-use account, or **Send email invite**. **Set password** changes anyone's password.
- **Roles & permissions tab:** create roles and tick **View / Edit / Delete** for each section, and choose whether the role sees **All leads** or **Only their own**. The *Lead data* and *Agents* rows are enforced by the database; the page rows control which pages appear and which buttons show.

Older notes:
Open **Users** (only the owner sees it), enter an email, pick a role, and for agents type their **agent name** exactly as it appears in the lead's SDR, Closer or Call task field. They get an email with a link to choose a password.

| Role | Can do |
|---|---|
| **Owner** | Everything: users, delete, export, settings, Google connection, import |
| **Admin** (managers) | All leads, edit, assign, reports, export, settings. No user management |
| **Agent** (SDRs and closers) | Only leads where they are the SDR, Closer or Call-task agent, plus leads they created. Can add leads, log calls and edit their own leads. No export, no delete |
| **Export** | Read-only on all leads, plus Export CSV/JSON |

These rules are enforced **inside the database** (Row Level Security), not only by hiding buttons.

---

## Everyday use: quick tour
- **Today's calls** starts empty. Add clients with the “Add a client” box or with **More → + Add to today's calls** on any lead. Leads with a follow-up or final report due today or overdue appear here automatically. **No answer** logs the call and moves the lead to tomorrow.
- Every lead row has **Call** (opens Zoom Phone, then the log dialog), **Email**, **Log** and **More**. More contains Text/SMS, Copy #, Zoom, Add to today, Assign to…, and Stage.
- The coloured stripe on the left of each row shows the meeting status: green = accepted, amber = not accepted, red = declined, purple = closed.
- Search and the stage and agent filters in the sidebar apply to every page.
- **Export all data** downloads a full JSON backup. **Export to Excel (CSV)** downloads a spreadsheet that opens correctly in Excel.

## Running it on your own computer (for developers)
```powershell
npm install
```
```powershell
copy .env.example .env.local
```
Fill in the `NEXT_PUBLIC_*` values, then run:
```powershell
npm run dev
```
Open http://localhost:3000. Backend: `npx supabase functions serve api --no-verify-jwt --env-file supabase/.env`.

## Troubleshooting
- **“Your account has no CRM profile yet”**: run `select * from profiles;` in the SQL Editor. Insert or fix the row for that user.
- **Calendar says “not connected”**: as the owner, open Settings and click **Connect Google**. If Google shows “access blocked”, add the account as a Test user (step 5.3).
- **Google disconnects after 7 days**: publish the OAuth consent screen (step 5.3).
- **Tally leads don't arrive**: open Supabase → Edge Functions → `api` → Logs. “Invalid signature” means the `TALLY_SIGNING_SECRET` secret does not match Tally's.
- **An agent can't see a lead**: the lead's SDR, Closer or Call task must match the agent name on the Users page. Upper and lower case don't matter.
