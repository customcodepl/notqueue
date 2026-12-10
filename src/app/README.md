# app

Next.js App Router: pages, layouts and UI. Client mutations go through `/api/v1`; Server Components may call `application` with the same auth context. Clients never query Supabase directly.

- **May import:** `application`, `core`, `i18n`.
- **Must not import:** `infra`. Entry points that need adapters or use cases get them from the composition root in `src/server/` ([ADR-0015](../../docs/adr/0015-composition-root.md)); `api/v1/[[...route]]/route.ts` hands every request to the Hono app.

## Screens
- `/login`, `/login/check-email`, `/account/password` (F-AUTH-LOGIN) the signed-in landing page `/app`, which lists the user's organizations, role and venues (F-AUTH-RBAC), and `/invite`, where an invitee accepts with a new password, by signing in first, or as the signed-in invitee; it reads the organization and token from the link's fragment, which never reaches the server (F-AUTH-INVITES, [ADR-0036](../../docs/adr/0036-invitation-tokens-addressed-by-organization.md)); and `/app/orgs/[orgId]/invitations`, a minimal admin page to invite, resend and revoke, until F-STAFF-MGMT replaces it. They are unstyled until F-DESIGN-SYSTEM; `globals.css` only keeps controls visible, focusable and at the 48 px staff target size.
- Protected pages call `requireSignedIn(path)` from `src/server/session.ts`; `app/app/layout.tsx` does it for everything under `/app`.
- `_auth/` (private folder, not a route): `callApi` for the screens' calls to `/api/v1` and the mapping from problem `code` to the `errors` messages; the address a link was sent to, kept in `sessionStorage`, never in the URL; `useHydrated`, which keeps credential forms disabled until hydration. The forms use `method="post"`, so a native submit never puts a password in a URL.
