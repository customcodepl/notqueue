"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import {
  checkPassword,
  PASSWORD_MIN_LENGTH,
  type PasswordProblem,
} from "@/core/auth/password-policy";
import { isLocale } from "@/core/i18n/locale";
import {
  resolveLocalizedText,
  type LocalizedText,
} from "@/core/i18n/localized-text";
import { parseInvitationLinkFragment } from "@/core/invitations/token";

import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Alert, Card, LiveMessage } from "@/ui/surface";
import { TextLink } from "@/ui/text-link";

import {
  callApi,
  errorMessageCode,
  type ErrorMessageCode,
} from "../_auth/api-client";
import { useHydrated } from "../_auth/use-hydrated";

interface Preview {
  organizationName: string;
  role: "admin" | "staff";
  venueNames: LocalizedText[];
  email: string;
  accountExists: boolean;
}

type InvitationLink = { orgId: string; token: string };

type Loaded =
  | { kind: "failed"; code: ErrorMessageCode }
  | { kind: "ready"; preview: Preview };

type Message =
  | { kind: "problem"; problem: PasswordProblem | "weak_password" }
  | { kind: "error"; code: ErrorMessageCode };

const PASSWORD_PROBLEMS = new Set([
  "too_short",
  "too_long",
  "needs_letter_and_digit",
  "weak_password",
]);

/** Codes after which nothing on this page can help: the invitation is gone. */
const FINAL = new Set<ErrorMessageCode>([
  "invitation_not_found",
  "invitation_expired",
  "invitation_closed",
  "already_member",
]);

const ERROR_ID = "invite-error";

// Reads the organization and token from the fragment (ADR-0036), shows what
// the invitation offers, and accepts it in one of three ways: a new account
// with a password, signing in to the existing account first, or as the
// signed-in invitee.
function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function InviteFlow({
  signedInEmail,
}: {
  signedInEmail: string | null;
}) {
  const t = useTranslations("invite");
  // Null in the server render: the fragment exists only in the browser.
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => null,
  );
  // Undefined until hydrated, null for a page opened without a valid link.
  const link = useMemo(
    () => (hash === null ? undefined : parseInvitationLinkFragment(hash)),
    [hash],
  );
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!link) return;
    let current = true;
    void callApi("/invitations/preview", { method: "POST", body: link }).then(
      (result) => {
        if (!current) return;
        setLoaded(
          result.ok
            ? { kind: "ready", preview: result.data as Preview }
            : { kind: "failed", code: errorMessageCode(result.code) },
        );
      },
    );
    return () => {
      current = false;
    };
  }, [link]);

  if (link === null) return <Final text={t("missingLink")} />;
  if (!link || !loaded) {
    return (
      <p role="status" className="text-body text-muted">
        {t("loading")}
      </p>
    );
  }
  if (loaded.kind === "failed") return <Failed code={loaded.code} />;
  return (
    <Ready link={link} preview={loaded.preview} signedInEmail={signedInEmail} />
  );
}

function Final({ text }: { text: string }) {
  const t = useTranslations("invite");
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="error">{text}</Alert>
      <TextLink href="/app" className="self-start">
        {t("goToApp")}
      </TextLink>
    </div>
  );
}

function Failed({ code }: { code: ErrorMessageCode }) {
  const tErrors = useTranslations("errors");
  return <Final text={tErrors(code)} />;
}

function Ready({
  link,
  preview,
  signedInEmail,
}: {
  link: InvitationLink;
  preview: Preview;
  signedInEmail: string | null;
}) {
  const t = useTranslations("invite");
  const tErrors = useTranslations("errors");
  const requested = useLocale();
  const locale = isLocale(requested) ? requested : "pl";
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [final, setFinal] = useState<ErrorMessageCode | null>(null);

  const signedInAsInvitee =
    signedInEmail !== null &&
    signedInEmail.toLowerCase() === preview.email.toLowerCase();

  async function accept(password?: string) {
    const result = await callApi("/invitations/accept", {
      method: "POST",
      body: { ...link, ...(password === undefined ? {} : { password }) },
    });
    if (result.ok) {
      router.replace("/app");
      router.refresh();
      return;
    }
    setBusy(false);
    const code = errorMessageCode(result.code);
    if (FINAL.has(code)) {
      setFinal(code);
      return;
    }
    const rule = result.errors.find((e) => e.path === "body.password")?.code;
    setMessage(
      code === "validation_failed" && rule && PASSWORD_PROBLEMS.has(rule)
        ? { kind: "problem", problem: rule as PasswordProblem }
        : { kind: "error", code },
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (signedInAsInvitee) {
      setBusy(true);
      await accept();
      return;
    }
    const password = String(
      new FormData(event.currentTarget).get("password") ?? "",
    );
    if (preview.accountExists) {
      setBusy(true);
      const signIn = await callApi("/auth/sign-in", {
        method: "POST",
        body: { email: preview.email, password },
      });
      if (!signIn.ok) {
        setBusy(false);
        setMessage({ kind: "error", code: errorMessageCode(signIn.code) });
        return;
      }
      await accept();
      return;
    }
    const problem = checkPassword(password);
    if (problem) {
      setMessage({ kind: "problem", problem });
      return;
    }
    setBusy(true);
    await accept(password);
  }

  async function signOut() {
    setBusy(true);
    await callApi("/auth/sign-out", { method: "POST" });
    router.refresh();
    setBusy(false);
  }

  if (final) return <Failed code={final} />;

  const details = (
    <section className="flex flex-col gap-2 text-body text-fg">
      <p className="text-body-strong">
        {t("invitedTo", {
          organization: preview.organizationName,
          role: preview.role,
        })}
      </p>
      <p className="text-muted">{t("forEmail", { email: preview.email })}</p>
      {preview.venueNames.length === 0 ? (
        <p>{t("allVenues")}</p>
      ) : (
        <>
          <p>{t("venues")}</p>
          <ul className="list-disc pl-6">
            {preview.venueNames.map((name, index) => (
              <li key={index}>
                {resolveLocalizedText(name, { locale, fallback: locale })}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );

  if (signedInEmail !== null && !signedInAsInvitee) {
    return (
      <Card>
        {details}
        <Alert tone="error">
          {t("mismatch", { current: signedInEmail, invited: preview.email })}
        </Alert>
        <Button
          variant="secondary"
          disabled={busy || !hydrated}
          onClick={() => void signOut()}
        >
          {t("signOut")}
        </Button>
      </Card>
    );
  }

  const text =
    message?.kind === "problem"
      ? t(`problems.${message.problem}`, { min: PASSWORD_MIN_LENGTH })
      : message
        ? tErrors(message.code)
        : null;
  const needsPassword = !signedInAsInvitee;
  const newAccount = needsPassword && !preview.accountExists;

  return (
    <Card>
      {details}
      <form
        // POST, so a submit before hydration never puts the password in a URL.
        method="post"
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4"
        aria-busy={busy}
        aria-labelledby="invite-action"
      >
        <h2 id="invite-action" className="text-title text-fg">
          {signedInAsInvitee
            ? t("acceptSignedIn", { email: preview.email })
            : newAccount
              ? t("newAccountTitle")
              : t("signInTitle")}
        </h2>
        {needsPassword && (
          <>
            <p id="invite-hint" className="text-body text-muted">
              {newAccount
                ? t("newAccountHint", { email: preview.email })
                : t("signInHint", { email: preview.email })}
            </p>
            {/* For password managers: the account's address. */}
            <input
              type="email"
              name="username"
              autoComplete="username"
              value={preview.email}
              readOnly
              hidden
            />
            <label className="flex flex-col gap-2 text-body-strong text-fg">
              {t("password")}
              <Input
                name="password"
                type="password"
                autoComplete={newAccount ? "new-password" : "current-password"}
                required
                maxLength={256}
                aria-describedby={`invite-hint${newAccount ? " invite-password-hint" : ""} ${ERROR_ID}`}
                aria-invalid={message !== null || undefined}
              />
            </label>
            {newAccount && (
              <p id="invite-password-hint" className="text-small text-muted">
                {t("passwordHint", { min: PASSWORD_MIN_LENGTH })}
              </p>
            )}
          </>
        )}
        <LiveMessage id={ERROR_ID} role="alert" tone="error">
          {text}
        </LiveMessage>
        <Button type="submit" disabled={busy || !hydrated}>
          {t("accept")}
        </Button>
      </form>
    </Card>
  );
}
