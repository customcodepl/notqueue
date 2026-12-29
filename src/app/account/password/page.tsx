import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";

import { requireSignedIn } from "@/server/session";

import { PageShell } from "@/ui/page-shell";
import { Card } from "@/ui/surface";

import { ShellActions } from "../../_shell/shell-actions";
import { PasswordForm } from "./password-form";

const PATH = "/account/password";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("accountPassword");
  return { title: t("title") };
}

// Reached signed in: from a reset link (the callback signs in first) or
// from the signed-in pages.
export default async function AccountPasswordPage() {
  await requireSignedIn(PATH);
  const t = await getTranslations("accountPassword");
  const { accountPassword, errors } = await getMessages();

  return (
    <PageShell
      width="narrow"
      homeHref="/app"
      actions={<ShellActions signedIn />}
    >
      <h1 className="text-h1">{t("title")}</h1>
      <Card>
        <NextIntlClientProvider messages={{ accountPassword, errors }}>
          <PasswordForm
            signInPath={`/login?next=${encodeURIComponent(PATH)}`}
          />
        </NextIntlClientProvider>
      </Card>
    </PageShell>
  );
}
