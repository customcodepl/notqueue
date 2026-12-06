import { requireSignedIn } from "@/server/session";

// Every page under /app needs a session. Pages that need the identity ask
// again (getAuthContext runs once per request); a layout doesn't re-run on
// client navigation, so a page that must not render signed out checks too.
export default async function SignedInLayout({
  children,
}: LayoutProps<"/app">) {
  await requireSignedIn("/app");
  return children;
}
