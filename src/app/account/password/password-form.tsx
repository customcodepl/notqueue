"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  checkPassword,
  PASSWORD_MIN_LENGTH,
  type PasswordProblem,
} from "@/core/auth/password-policy";

import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Alert, LiveMessage } from "@/ui/surface";
import { TextLink } from "@/ui/text-link";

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
        <Alert tone="success">{t("saved")}</Alert>
        <TextLink href="/app" className="self-start">
          {t("continue")}
        </TextLink>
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
      <label className="flex flex-col gap-2 text-body-strong text-fg">
        {t("newPassword")}
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          maxLength={256}
          aria-describedby="password-hint password-error"
          aria-invalid={message?.kind === "problem" || undefined}
        />
      </label>
      <p id="password-hint" className="text-small text-muted">
        {t("hint", { min: PASSWORD_MIN_LENGTH })}
      </p>
      <LiveMessage id="password-error" role="alert" tone="error">
        {text}
      </LiveMessage>
      <Button type="submit" disabled={busy || !hydrated}>
        {t("submit")}
      </Button>
    </form>
  );
}
