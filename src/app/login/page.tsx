import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { sanitizeNextPath } from "@/core/auth/next-path";
import { getAuthContext } from "@/server/session";
import { PageShell } from "@/ui/page-shell";
import { Card } from "@/ui/surface";

import { ShellActions } from "../_shell/shell-actions";
import { LoginForm } from "./login-form";

const SIGNED_IN_PATH = "/app";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;
  const nextPath = sanitizeNextPath(next, SIGNED_IN_PATH);
  if ((await getAuthContext()).status === "signed_in") redirect(nextPath);

  const t = await getTranslations("login");
  const { login, errors } = await getMessages();

  return (
    <PageShell width="narrow" actions={<ShellActions />}>
      <h1 className="text-h1">{t("title")}</h1>
      <Card>
        <NextIntlClientProvider messages={{ login, errors }}>
          <LoginForm
            nextPath={nextPath}
            linkError={
              error === "link_invalid" || error === "rate_limited"
                ? error
                : null
            }
          />
        </NextIntlClientProvider>
      </Card>
    </PageShell>
  );
}
