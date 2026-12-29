"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  EMAIL_LINK_RESEND_SECONDS,
  EMAIL_LINK_VALID_MINUTES,
} from "@/core/auth/email-link";

import { Button } from "@/ui/button";
import { LiveMessage } from "@/ui/surface";
import { TextLink } from "@/ui/text-link";

import { callApi, errorMessageCode } from "../../_auth/api-client";
import {
  type LinkKind,
  maskEmail,
  readPendingEmail,
} from "../../_auth/pending-email";

const noSubscribe = () => () => {};

// The address comes from this tab's sessionStorage, never from the URL; a
// fresh tab or blocked storage shows the message without it and no resend.
export function CheckEmail({ kind: urlKind }: { kind: LinkKind }) {
  const t = useTranslations("checkEmail");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const pendingJson = useSyncExternalStore(
    noSubscribe,
    () => JSON.stringify(readPendingEmail()),
    () => "null",
  );
  const pending = JSON.parse(pendingJson) as ReturnType<
    typeof readPendingEmail
  >;
  const kind = pending?.kind ?? urlKind;

  const [secondsLeft, setSecondsLeft] = useState(EMAIL_LINK_RESEND_SECONDS);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  async function resend() {
    if (!pending) return;
    setBusy(true);
    const result = await callApi(
      kind === "link" ? "/auth/email-link" : "/auth/password-reset",
      { method: "POST", body: { email: pending.email, locale } },
    );
    setBusy(false);
    setStatus(
      result.ok
        ? { text: t("resent"), error: false }
        : { text: tErrors(errorMessageCode(result.code)), error: true },
    );
    setSecondsLeft(EMAIL_LINK_RESEND_SECONDS);
  }

  const email = pending ? maskEmail(pending.email) : t("yourAddress");

  return (
    <div className="flex flex-col gap-4 text-body">
      <p className="text-fg">
        {kind === "link" ? t("sentLink", { email }) : t("sentReset", { email })}
      </p>
      <p className="text-muted">
        {t("validity", { minutes: EMAIL_LINK_VALID_MINUTES })}
      </p>
      <p className="text-muted">{t("spam")}</p>
      {pending && (
        <Button
          variant="secondary"
          disabled={busy || secondsLeft > 0}
          onClick={() => void resend()}
        >
          {secondsLeft > 0
            ? t("resendIn", { seconds: secondsLeft })
            : t("resend")}
        </Button>
      )}
      <LiveMessage role="status" tone={status?.error ? "error" : "success"}>
        {status?.text}
      </LiveMessage>
      <TextLink href="/login" className="self-start">
        {t("back")}
      </TextLink>
    </div>
  );
}
