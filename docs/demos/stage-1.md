# Stage 1 demo: Tenancy, auth & operator console

Run on the deployed app at the end of Stage 1 (see "Done when" in [ROADMAP.md](../ROADMAP.md#stage-1-tenancy-auth--operator-console)). Each feature adds its steps; features that are not done yet have no steps here.

Steps marked _automated_ are checked by Playwright specs that run against every PR preview; they count as run when the "Preview E2E" status is green on the preview of the stage's last PR ([ADR-0020](../adr/0020-stage-demos-partly-automated-on-previews.md)). Run every other step by hand.

## Setup
- Logged in to GitHub, Vercel (team NotQueue) and Supabase (staging and production projects).
- Docker running, for the local checks (steps 4, 17 and 27).

## Steps and expected results

### Tenant model and RLS (F-TENANT-CORE)
1. In the "Deploy" run of the F-TENANT-CORE merge, open the "Migrate staging" and "Migrate production" logs.
   - **Expected:** `pnpm db:migrate` prints `Migrations applied.` in both jobs.
2. In the Supabase SQL editor of the staging project, run:
   ```sql
   begin;
   insert into app.organizations (id, name) values
     ('00000000-0000-4000-8000-00000000000a', 'Demo A'),
     ('00000000-0000-4000-8000-00000000000b', 'Demo B');
   insert into app.venues (org_id, slug, name, timezone) values
     ('00000000-0000-4000-8000-00000000000a', 'demo-a', '{"pl": "Lokal A"}', 'Europe/Warsaw'),
     ('00000000-0000-4000-8000-00000000000b', 'demo-b', '{"pl": "Lokal B"}', 'Europe/Warsaw');
   set local role app_tenant;
   select count(*) as without_context from app.venues;
   select set_config('app.org_id', '00000000-0000-4000-8000-00000000000a', true);
   select slug as tenant_a_sees from app.venues;
   rollback;
   ```
   - **Expected:** `without_context` is 0; `tenant_a_sees` lists only `demo-a`. Nothing is left behind (rollback).
3. In the same editor, run `begin; set local role notqueue_api; select count(*) from app.venues; rollback;`.
   - **Expected:** `permission denied for schema app`: the runtime role sees nothing without the tenant helper.
4. Locally: `pnpm db:start && pnpm db:migrate && pnpm test:integration`.
   - **Expected:** the isolation tests pass for `organizations`, `venues` and `outbox_events`, and the catalog test lists every table in `app` as registered with RLS forced. From F-AUTH-LOGIN on, `profiles` is registered as a user-scoped table and covered by the user-isolation tests (`user-isolation.int.test.ts`). From F-AUTH-RBAC on, `memberships` and `membership_venues` are registered as tenant tables (from F-AUDIT-LOG on, `audit_events` too; from F-AUTH-INVITES on, `invitations` and `invitation_venues`; from F-PLATFORM-CONSOLE on, `platform_admins` as a user-scoped table, covered by `user-isolation.int.test.ts`), and `src/server/isolation.int.test.ts` covers every endpoint (see step 18).
5. After `DATABASE_URL` for Preview was switched to `notqueue_api`, redeploy the latest preview and open its `/api/v1/health`.
   - **Expected:** 200 with `"status": "ok"`. Only then switch Production.
6. Open https://notqueue.vercel.app/api/v1/health after `DATABASE_URL` for Production was switched to `notqueue_api` and production redeployed.
   - **Expected:** 200 with `"status": "ok"`; in the production SQL editor, `select usename, count(*) from pg_stat_activity where usename = 'notqueue_api' group by 1` shows the role's connections.

### Staff authentication (F-AUTH-LOGIN)
Test data: the staging test user (`E2E_STAFF_EMAIL`) for the automated steps; for the manual steps, a staging user with an inbox you can read on a phone (create it in Supabase → Authentication → Users → "Add user", "Auto Confirm User" on). Supabase Auth of the staging project is configured as in the README ("Secrets and variables").

7. _Automated_ (`e2e/auth.spec.ts`): open `/app` on the preview while signed out.
   - **Expected:** redirect to `/login?next=%2Fapp` with the heading "Zaloguj się".
8. _Automated_: on `/login`, sign in with the test user's address and a wrong password.
   - **Expected:** "Nieprawidłowy e-mail lub hasło." under the form; the URL stays `/login`.
9. _Automated_: sign in with the right password, then press "Wyloguj" and open `/app` again.
   - **Expected:** `/app` shows "Zalogowano jako <address>"; after signing out, `/app` redirects to `/login` again.
10. On a phone, on `/login` with the language set to English, enter your address and press "Email me a sign-in link".
    - **Expected:** "Check your inbox" with the masked address. Within a minute, an email "Link do logowania · Sign-in link — notqueue" arrives from the Brevo sender, in Polish and English, and is not in spam; its headers show `spf=pass` and `dkim=pass`. The link opens `/app` signed in. Opening the same link again lands on `/login` with "This link has expired or was already used".
11. On `/login`, enter the address and press "Forgot your password?"; open the "Ustaw nowe hasło · Set a new password" email.
    - **Expected:** the link opens "Set a new password". `abcdefghij` is refused with "The password needs both letters and digits."; a valid password is saved, and signing in with it works.
12. Signed in on the phone, close the browser completely, reopen it and open `/app`.
    - **Expected:** still signed in.
13. Sign in on a second device (a laptop), then sign out on the phone.
    - **Expected:** the laptop stays signed in; on the phone, `/app` redirects to `/login`.
14. Signed out, open `/api/v1/me` on the preview.
    - **Expected:** 401 problem+json with `"code": "unauthenticated"`.

### Roles and authorization (F-AUTH-RBAC)
Setup, once, after the F-AUTH-RBAC merge has migrated staging (`0003`): in the staging SQL editor, run the script below with the staging test user's address (`E2E_STAFF_EMAIL`) in place of `<E2E_STAFF_EMAIL>`. The editor shows only the last statement's result, so the membership is inserted last, with `returning`.
- **Expected:** one row, `00000000-0000-4000-8000-0000000e2e01 | admin | all | active`.
- An empty result means that the address matches no user. List the users with `select email from auth.users order by created_at;`, then run the script again with the address as it is stored there.

Every statement is idempotent, so running the script again changes nothing.
```sql
insert into app.organizations (id, name)
  values ('00000000-0000-4000-8000-0000000e2e01', 'E2E Org')
  on conflict do nothing;
insert into app.venues (id, org_id, slug, name, timezone)
  values ('00000000-0000-4000-8000-0000000e2e11',
          '00000000-0000-4000-8000-0000000e2e01',
          'e2e-venue', '{"pl": "Lokal E2E", "en": "E2E Venue"}', 'Europe/Warsaw')
  on conflict do nothing;
insert into app.memberships (org_id, user_id, role)
  select '00000000-0000-4000-8000-0000000e2e01', id, 'admin'
  from auth.users where email = lower(trim('<E2E_STAFF_EMAIL>'))
  on conflict (org_id, user_id) do update
    set role = 'admin', venue_scope = 'all', status = 'active'
  returning org_id, role, venue_scope, status;
```

15. _Automated_ (`e2e/landing.spec.ts`): sign in on the preview as the test user.
    - **Expected:** `/app` lists "E2E Org" under "Twoje organizacje", with "Rola: Administrator" and the venue "Lokal E2E".
16. _Automated_: signed in, request `/api/v1/orgs/00000000-0000-4000-8000-0000000e2e01`, then `/api/v1/orgs/<any other UUID>`.
    - **Expected:** 200 with `"role": "admin"` for E2E Org; 404 problem+json with `"code": "not_found"` for the other.
17. Locally: `pnpm db:start && pnpm db:migrate && pnpm db:seed && pnpm dev`, then sign in at `/login` as `venue-staff@demo.local` (password printed by the seed), and in another browser as `staff@demo.local`.
    - **Expected:** the staff member sees "Demo Bistro sp. z o.o." with "Rola: Personel" and only the venue "Demo Bistro"; the admin sees "Rola: Administrator" and both "Demo Bistro" and "Demo Bistro Ogród". (Also automated locally, `@local`.)
18. In the CI run of the F-AUTH-RBAC PR, open the "Integration" job's log.
    - **Expected:** `src/server/isolation.int.test.ts` passes: for every tenant endpoint, a member of another tenant gets 404 and a staff member outside the venue scope gets 404, and no `user` or `public` endpoint returns another tenant's IDs. The suite fails on an endpoint without an access class.

### Audit log (F-AUDIT-LOG)
19. After "Migrate staging" has applied `0004` (Deploy run of the F-AUDIT-LOG merge), run in the Supabase SQL editor of the staging project: `truncate app.audit_events;`
    - **Expected:** `ERROR: app.audit_events is append-only`, although the editor runs as the table's owner. (A truncate, because the update and delete triggers fire per row and the table may still be empty.)
20. In the same editor, run `begin; set local role app_tenant; select count(*) from app.audit_events; rollback;`.
    - **Expected:** `permission denied for table audit_events`: a tenant can't read the log, not even its own entries.
21. In the CI run of the F-AUDIT-LOG PR, open the "Integration" job's log.
    - **Expected:** `src/infra/db/audit-events.int.test.ts` and `src/infra/db/audit-log.int.test.ts` pass (policies, constraints, the append-only trigger for every role, entries committed and rolled back with the work, platform work without an entry refused), and `src/infra/db/isolation.int.test.ts` covers `app.audit_events`.

### Invitations (F-AUTH-INVITES)
Setup, once, after the F-AUTH-INVITES merge (product owner, steps in the PR): "Migrate staging" has applied `0005`; Vercel Preview has `SUPABASE_SECRET_KEY` (the staging project's dedicated secret key, `sb_secret_…`, not the publishable key), `SMTP_URL` (Brevo's SMTP relay with an SMTP key) and `EMAIL_FROM`; the latest preview was redeployed after they were set. You need an inbox you can read that has no notqueue account on staging.

22. _Automated_ (`e2e/invitations.spec.ts`): open `/invite#o=00000000-0000-4000-8000-000000000000&t=AAAA…` (43 × `A`) on the preview, then `/invite` without a fragment; signed in as the test user, invite the test user's own address on the "Zaproszenia" page (no email is sent).
    - **Expected:** "Ten link z zaproszeniem jest nieprawidłowy. Poproś o nowe zaproszenie."; without a fragment, "Ta strona potrzebuje linku z e-maila z zaproszeniem…"; the own address gives "Ta osoba należy już do organizacji.", which proves the preview's `SUPABASE_SECRET_KEY` (a wrong key answers "Logowanie jest chwilowo niedostępne…").
23. On the preview, sign in as the test user, open "Zaproszenia" under "E2E Org", and invite your inbox as "Pracownik" with "Wybrane lokale" → "Lokal E2E", email language Polish.
    - **Expected:** "Wysłano zaproszenie na adres …", and the address under "Oczekujące zaproszenia" with "1 lokal". Within a minute the inbox has "Zaproszenie do E2E Org — notqueue", from Brevo's shared domain, with a link to the preview's `/invite#o=…&t=…` and "Link jest ważny przez 7 dni".
24. Open the link in a private window, set a password that is too short, then a valid one, and accept.
    - **Expected:** the short password is refused with "Hasło jest za krótkie…"; then `/app` shows "Zalogowano jako <your address>", "E2E Org" with "Rola: Personel" and only "Lokal E2E". Opening the link again says "To zaproszenie zostało już użyte albo wycofane."
25. Back as the test user, invite a second address, click "Wycofaj", then open that email's link.
    - **Expected:** the invitation leaves the list ("Wycofano zaproszenie dla …"); the link says "To zaproszenie zostało już użyte albo wycofane."
26. In the staging SQL editor: `select action, actor_kind, payload from app.audit_events where target_type = 'invitation' order by occurred_at desc limit 5;`
    - **Expected:** `staff.invitation.revoked`, `staff.invitation.created`, `staff.invitation.accepted` (by the invitee's user ID, with a `membershipId`) and `staff.invitation.created`; payloads hold only `role`, `venueScope`, `venueCount` and IDs, never an address.
27. Locally, the same flow through Mailpit is automated (`@local` in `e2e/invitations.spec.ts`: a new account, an existing account signing in to accept, a revoked link). In the CI run of the F-AUTH-INVITES PR, the "Integration" job passes `src/server/isolation.int.test.ts` with the six invitation routes and the case "a token of A finds nothing under B's ID", and `src/infra/db/invitations-flow.int.test.ts` (two concurrent acceptances make one member).
    - **Expected:** both green.

### Operator console (F-PLATFORM-CONSOLE)
Setup, once, after the F-PLATFORM-CONSOLE merge: "Migrate staging" has applied `0006`. Make your own staging account the operator (F-PLATFORM-CONSOLE decision 8; the E2E test user stays a non-operator). In the staging SQL editor, run the statement below with your address in place of `<YOUR_EMAIL>`.
- **Expected:** one row with your user ID. An empty result means the address matches no user; list them with `select email from auth.users order by created_at;`.

```sql
insert into app.platform_admins (user_id)
  select id from auth.users where email = lower(trim('<YOUR_EMAIL>'))
  on conflict do nothing
  returning user_id;
```
You also need an inbox you can read that has no notqueue account on staging, for the new organization's first admin.

28. _Automated_ (`e2e/platform.spec.ts`): signed in on the preview as the test user, look for "Konsola operatora" on `/app`, then open `/platform` and `/api/v1/platform/organizations`.
    - **Expected:** no console link; `/platform` answers 404; the API answers 404 problem+json with `"code": "not_found"`.
29. Sign in on the preview with your operator account and follow "Konsola operatora".
    - **Expected:** `/platform` lists every staging organization, "E2E Org" among them, with its status, venue count and member count.
30. Press "Nowa organizacja". Enter a name, a venue name, `Nie Tak` as "Nazwa w linku" ("Adres lokalu" before F-DESIGN-SYSTEM) and your spare inbox as the admin's address, and press "Utwórz organizację". Then enter `demo-<today's date>` in that field and press it again.
    - **Expected:** first "Popraw zaznaczone pola." with the message under "Nazwa w linku"; "Strefa czasowa" is preselected as `Europe/Warsaw`. Then the organization's page opens with "Wysłano zaproszenie na adres …", the address under "Oczekujące zaproszenia", and within a minute the inbox has "Zaproszenie do <name> — notqueue".
31. Open the link in a private window, set a password and accept.
    - **Expected:** "Zaproszono Cię do organizacji <name> jako administratora."; then `/app` lists only the new organization, with "Rola: Administrator" and the venue. (Also automated locally, `@local`, with the suspension in step 32.)
32. As the operator, press "Zawieś" on the organization's page; as the new admin, reload `/app` and open `/api/v1/orgs/<the organization's ID>`. Then press "Przywróć" and reload again.
    - **Expected:** "Zawieszono."; the admin sees the organization with a "Zawieszona" badge ("<name> · Zawieszona" before F-DESIGN-SYSTEM) with "Ta organizacja jest zawieszona…" and no "Zaproszenia" link, and the API answers 403 problem+json with `"code": "organization_suspended"`. After "Przywróć", the organization and its link are back.
33. As the operator, set "Dni do anonimizacji danych klientów" to `0` and save, then to `60`. Add a venue, then press "Zawieś" in its row (named "Zawieś: <venue>" for screen readers).
    - **Expected:** `0` is refused with "Wpisz liczbę od 1 do 365."; `60` gives "Zapisano." and stays after a reload. The venue appears in the venues table, then shows "Zawieszony".
34. In the staging SQL editor: `select action, actor_kind, payload from app.audit_events where actor_kind = 'operator' order by occurred_at desc limit 15;`
    - **Expected:** entries from steps 29–33, such as `platform.organization.listed`, `platform.organization.created`, `platform.venue.created`, `staff.invitation.created`, `platform.organization.suspended`, `platform.organization.reactivated`, `platform.organization.retention_changed` (payload `{"from": 30, "to": 60}`), `platform.venue.suspended` and `platform.organization.viewed`. Payloads hold only IDs, enums and numbers, never a name or an address.
35. In the CI run of the F-PLATFORM-CONSOLE PR, open the "Integration" and "Build and E2E" jobs' logs.
    - **Expected:** "Integration" passes `src/server/isolation.int.test.ts` with the `platform` routes (a non-operator member gets 404, an anonymous caller 401), `src/server/platform-flow.int.test.ts` (create a tenant end to end through Mailpit), `src/infra/db/platform-unit-of-work.int.test.ts` and `src/infra/db/suspension.int.test.ts`; "Build and E2E" passes the `@local` onboarding flow in `e2e/platform.spec.ts`.

## Runs
| Date | Result | Notes |
|---|---|---|
| 2026-11-15 | F-TENANT-CORE steps 1–6 pass | Step 1: "Migrate staging" applied `0001` in the Deploy run of the PR #27 merge. Step 4 ran locally before the merge. Steps 2 and 3 ran in the staging SQL editor. Step 5: the PR #27 preview (`a423abc`) was redeployed after the Preview switch, and health returned 200. The original production project was in `eu-west-1`, contrary to [ADR-0002](../adr/0002-hosting-and-database.md), and held no tenant data. It was replaced by a new project in `eu-central-1`, with SSL enforcement on and the Data API off. The Deploy run was rerun, and "Migrate production" printed `Migrations applied.` on the new project. Production `DATABASE_URL` was pointed at the new project (user `postgres`), then switched to `notqueue_api`, and production was redeployed. Step 6: health returned 200 with `"status": "ok"`, and `pg_stat_activity` in the new project showed `notqueue_api` connections. Steps 2 and 3 were also run on the new production project by mistake; both roll back, and a count afterwards showed no organizations or venues. |
| 2026-12-09 | F-AUTH-LOGIN steps 7–14 pass | Steps 7–9: "Preview E2E" was green on the PR #31 preview (`579ed82`), rerun after the merge had migrated staging. Steps 10–14 ran by hand on the same preview with a phone and a laptop. Hosted Auth was configured first: staging fully; production without custom SMTP and templates, which wait for the product domain. Step 10: the email arrived within seconds in the inbox, from Brevo's shared domain (`brevosend.com`), with SPF, DKIM and DMARC passing. A first attempt sent nothing because the test user was created with a mistyped address; the link form answers the same either way, by design. |
| 2026-12-10 | F-AUTH-RBAC steps 15–18 pass | Setup: "Migrate staging" applied `0003` in the Deploy run of the PR #35 merge. The first run of the setup script answered "Success. No rows returned": the SQL editor showed only the result of the final `commit`, and the address given matched no user in `auth.users`, so no membership was created. The membership was then inserted with the address as stored, with `returning` (one row, `admin`, `all`, `active`); the script above now works that way. Steps 15 and 16: "Preview E2E" on the PR #35 preview was rerun after the setup (attempt 2, 09:10 UTC), green on all three device profiles. Step 17 ran locally by hand. Step 18: in the PR #35 CI run (`381fd41`), the "Integration" job passed `src/server/isolation.int.test.ts` (21 tests). |
| 2026-12-10 | F-AUTH-INVITES steps 22–27 pass | Setup: the first CI run on `main` after the PR #38 merge failed in "Integration" (the runner's port 54322 was taken), so "Deploy" was skipped; after a rerun of the failed job, "Migrate staging" and "Migrate production" applied `0005`. The first invitations answered `auth_unavailable`: Sentry showed `Supabase Auth admin answered 401 no_authorization`, because Vercel Preview held the publishable key in `SUPABASE_SECRET_KEY`. A local check against the staging admin API reproduced that answer only with the publishable key. After the secret key `vercel_runtime` was set and the preview redeployed (Vercel deployment `74almeb9d`, commit `1f96516`), "Preview E2E" passed (45 tests). Step 22: automated, green on that preview. Steps 23–25 ran by hand on it; the email arrived through Brevo, and the invitee accepted in a private window after signing in to Vercel (Deployment Protection). Step 26: four entries (`revoked`, `created`, `accepted` with a `membershipId`, `created`), payloads with role, scope and venue count only. Step 27: in the PR #38 CI run (`1f96516`), "Build and E2E" passed the `@local` email flows of `e2e/invitations.spec.ts`, and "Integration" passed `src/server/isolation.int.test.ts` and `src/infra/db/invitations-flow.int.test.ts`. |
| 2026-12-29 | F-AUDIT-LOG steps 19–21 pass | Steps 19 and 20 ran in the staging SQL editor, with `0004`–`0006` on staging (applied by the Deploy runs of the PR #37, #38 and #44 merges; the latest Deploy run, of `878bfbe`, passed "Migrate staging"). Step 21: in the PR #37 CI run (`ac84486`), "Integration" passed `src/infra/db/audit-events.int.test.ts` (24 tests), `src/infra/db/audit-log.int.test.ts` (7) and `src/infra/db/isolation.int.test.ts` (44). |
| 2026-12-29 | F-PLATFORM-CONSOLE steps 28–35 pass | Setup: the product owner's staging account was added to `app.platform_admins`. Automated steps 7–9, 15, 16, 22 and 28: "Preview E2E" green on the preview of PR #56 (`d008c04`, `notqueue-1m67f9vvh`), the last PR merged before the stage closed, on all three device profiles; it holds every Stage 1 change, the fixes of #50 and #55 included. Steps 29–34 ran by hand on that preview. Step 30: the "Adres lokalu" field was first read as a street address; it takes the venue page's address (slug), so `Nie Tak` is refused as designed. The organization page lists the venue as its name with `slug · time zone · status`; unstyled until F-DESIGN-SYSTEM restyles the Stage 1 screens, the venue was easy to miss. A local run of the same flow showed the venue right after creation and after a reload. Step 35: in the PR #44 CI run (`7e0e223`), "Integration" passed `src/server/isolation.int.test.ts` (64 tests), `src/server/platform-flow.int.test.ts`, `src/infra/db/platform-unit-of-work.int.test.ts` and `src/infra/db/suspension.int.test.ts`; "Build and E2E" passed `e2e/platform.spec.ts`, the `@local` onboarding flow on desktop-chromium only, by design. |
