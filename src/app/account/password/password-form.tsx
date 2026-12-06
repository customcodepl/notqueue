"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  checkPassword,
  PASSWORD_MIN_LENGTH,
  type PasswordProblem,
} from "@/core/auth/password-policy";

import { callApi, errorMessageCode } from "../../_auth/api-client";
import { useHydrated } from "../../_auth/use-hydrated";

type Message =
  | { kind: "problem"; problem: PasswordProblem | "weak_password" }
  | { kind: "error"; code: ReturnType<typeof errorMessageCode> };

const PROBLEMS = new Set([
  "too_short",
  "too_long",
  "needs_letter_and_digit",
  "weak_password",
]);

// The same rule as the API checks (core/auth/password-policy), shown as a
// hint and checked before sending; the API's answer still decides.
export function PasswordForm({ signInPath }: { signInPath: string }) {
  const t = useTranslations("accountPassword");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(
      new FormData(event.currentTarget).get("password") ?? "",
    );
    const problem = checkPassword(password);
    if (problem) {
      setMessage({ kind: "problem", problem });
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await callApi("/me/password", {
      method: "PUT",
      body: { password },
    });
    setBusy(false);
    if (result.ok) {
      setSaved(true);
      return;
    }
    if (result.code === "unauthenticated") {
      router.replace(signInPath);
      return;
    }
    const rule = result.errors.find((e) => e.path === "body.password")?.code;
    setMessage(
      result.code === "validation_failed" && rule && PROBLEMS.has(rule)
        ? {
            kind: "problem",
            problem: rule as PasswordProblem | "weak_password",
          }
        : { kind: "error", code: errorMessageCode(result.code) },
    );
  }

  if (saved) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status">{t("saved")}</p>
        <Link href="/app">{t("continue")}</Link>
      </div>
    );
  }

  const text =
    message?.kind === "problem"
      ? t(`problems.${message.problem}`, { min: PASSWORD_MIN_LENGTH })
      : message
        ? tErrors(message.code)
        : null;

  return (
    <form
      method="post"
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4"
      aria-busy={busy}
    >
      <label className="flex flex-col gap-1">
        {t("newPassword")}
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          maxLength={256}
          aria-describedby="password-hint password-error"
          aria-invalid={message?.kind === "problem" || undefined}
        />
      </label>
      <p id="password-hint">{t("hint", { min: PASSWORD_MIN_LENGTH })}</p>
      <p id="password-error" role="alert">
        {text}
      </p>
      <button type="submit" disabled={busy || !hydrated}>
        {t("submit")}
      </button>
    </form>
  );
}
