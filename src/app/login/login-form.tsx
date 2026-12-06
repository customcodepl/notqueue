"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { callApi, errorMessageCode } from "../_auth/api-client";
import { useHydrated } from "../_auth/use-hydrated";
import { type LinkKind, savePendingEmail } from "../_auth/pending-email";

type Message =
  | { kind: "error"; code: ReturnType<typeof errorMessageCode> }
  | { kind: "linkInvalid" }
  | { kind: "emailRequired" };

const ERROR_ID = "login-error";

// Email and password, plus the two actions that need only the email: a
// sign-in link and a password reset link (F-AUTH-LOGIN decision 7).
export function LoginForm({
  nextPath,
  linkError,
}: {
  nextPath: string;
  linkError: "link_invalid" | "rate_limited" | null;
}) {
  const t = useTranslations("login");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(
    linkError === "link_invalid"
      ? { kind: "linkInvalid" }
      : linkError
        ? { kind: "error", code: linkError }
        : null,
  );

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(null);
    const result = await callApi("/auth/sign-in", {
      method: "POST",
      body: { email: form.get("email"), password: form.get("password") },
    });
    if (result.ok) {
      router.replace(nextPath);
      router.refresh();
      return;
    }
    setBusy(false);
    setMessage({ kind: "error", code: errorMessageCode(result.code) });
  }

  async function sendLink(kind: LinkKind) {
    const input = emailRef.current;
    if (!input || input.value === "" || !input.checkValidity()) {
      setMessage({ kind: "emailRequired" });
      input?.focus();
      return;
    }
    const email = input.value.trim();
    setBusy(true);
    setMessage(null);
    const result = await callApi(
      kind === "link" ? "/auth/email-link" : "/auth/password-reset",
      { method: "POST", body: { email, locale } },
    );
    if (result.ok) {
      savePendingEmail({ email, kind });
      router.push(`/login/check-email?kind=${kind}`);
      return;
    }
    setBusy(false);
    setMessage({ kind: "error", code: errorMessageCode(result.code) });
  }

  const text =
    message?.kind === "error"
      ? tErrors(message.code)
      : message?.kind === "linkInvalid"
        ? t("linkInvalid")
        : message?.kind === "emailRequired"
          ? t("emailRequired")
          : null;
  const credentialsWrong =
    message?.kind === "error" && message.code === "invalid_credentials";

  return (
    <form
      // POST, so a submit before hydration never puts the password in a URL.
      method="post"
      onSubmit={(event) => void signIn(event)}
      className="flex flex-col gap-4"
      aria-busy={busy}
    >
      <p id={ERROR_ID} role="alert">
        {text}
      </p>
      <label className="flex flex-col gap-1">
        {t("email")}
        <input
          ref={emailRef}
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          required
          maxLength={254}
          aria-describedby={text ? ERROR_ID : undefined}
          aria-invalid={
            credentialsWrong || message?.kind === "emailRequired" || undefined
          }
        />
      </label>
      <label className="flex flex-col gap-1">
        {t("password")}
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={256}
          aria-describedby={text ? ERROR_ID : undefined}
          aria-invalid={credentialsWrong || undefined}
        />
      </label>
      <button type="submit" disabled={busy || !hydrated}>
        {t("submit")}
      </button>
      <button
        type="button"
        disabled={busy || !hydrated}
        onClick={() => void sendLink("reset")}
      >
        {t("forgotPassword")}
      </button>
      <h2>{t("or")}</h2>
      <button
        type="button"
        disabled={busy || !hydrated}
        onClick={() => void sendLink("link")}
      >
        {t("sendLink")}
      </button>
    </form>
  );
}
