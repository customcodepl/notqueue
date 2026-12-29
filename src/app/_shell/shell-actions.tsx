import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { cookies } from "next/headers";

import { parseTheme, THEME_COOKIE } from "@/ui/theme";
import { ThemeSwitch } from "@/ui/theme-switch";

import { LocaleSwitcher } from "../locale-switcher";
import { SignOutButton } from "./sign-out-button";

/**
 * The header actions of the staff, admin and operator screens: language,
 * theme and, when signed in, sign out. Each client part gets only its
 * namespaces.
 */
export async function ShellActions({
  signedIn = false,
}: {
  signedIn?: boolean;
}) {
  const { localeSwitcher, theme, shell, errors } = await getMessages();
  const current = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <>
      <NextIntlClientProvider messages={{ localeSwitcher }}>
        <LocaleSwitcher />
      </NextIntlClientProvider>
      <NextIntlClientProvider messages={{ theme }}>
        <ThemeSwitch current={current} />
      </NextIntlClientProvider>
      {signedIn && (
        <NextIntlClientProvider messages={{ shell, errors }}>
          <SignOutButton />
        </NextIntlClientProvider>
      )}
    </>
  );
}
