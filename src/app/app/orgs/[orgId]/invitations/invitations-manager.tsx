"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";

import { Button } from "@/ui/button";
import { Choice, Fieldset, Input, NativeSelect } from "@/ui/input";
import { Card, LiveMessage, StatusBadge } from "@/ui/surface";

import {
  callApi,
  errorMessageCode,
  type ApiCallResult,
} from "../../../../_auth/api-client";
import { useHydrated } from "../../../../_auth/use-hydrated";

export interface PendingInvitation {
  invitationId: string;
  email: string;
  role: "admin" | "staff";
  venueCount: number;
  expired: boolean;
}

const FIELD_PROBLEMS = new Set([
  "invalid_email",
  "no_venues",
  "scope_not_allowed",
  "unknown_venue",
]);

type FieldProblem =
  "invalid_email" | "no_venues" | "scope_not_allowed" | "unknown_venue";

const STATUS_ID = "invitations-status";

// Invite, resend, revoke; each change goes through `/api/v1` and then
// re-renders the server page, which reads the list again.
export function InvitationsManager({
  orgId,
  defaultLocale,
  venues,
  invitations,
}: {
  orgId: string;
  defaultLocale: Locale;
  venues: { venueId: string; name: string }[];
  invitations: PendingInvitation[];
}) {
  const t = useTranslations("invitations");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<"admin" | "staff">("staff");
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(
    null,
  );

  function report(result: ApiCallResult, success: string) {
    setBusy(false);
    if (result.ok) {
      setStatus({ text: success, error: false });
      router.refresh();
      return true;
    }
    const field = result.errors[0]?.code;
    setStatus({
      text:
        result.code === "validation_failed" &&
        field &&
        FIELD_PROBLEMS.has(field)
          ? t(`invalidField.${field as FieldProblem}`)
          : tErrors(errorMessageCode(result.code)),
      error: true,
    });
    return false;
  }

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const email = String(form.get("email") ?? "").trim();
    setBusy(true);
    setStatus(null);
    const effectiveScope = role === "admin" ? "all" : scope;
    const result = await callApi(`/orgs/${orgId}/invitations`, {
      method: "POST",
      body: {
        email,
        role,
        venueScope: effectiveScope,
        venueIds: effectiveScope === "selected" ? form.getAll("venueIds") : [],
        locale: form.get("locale"),
      },
    });
    if (report(result, t("sent", { email }))) formElement.reset();
  }

  async function resend(invitation: PendingInvitation) {
    setBusy(true);
    setStatus(null);
    const result = await callApi(
      `/orgs/${orgId}/invitations/${invitation.invitationId}/resend`,
      { method: "POST" },
    );
    report(result, t("resent", { email: invitation.email }));
  }

  async function revoke(invitation: PendingInvitation) {
    setBusy(true);
    setStatus(null);
    const result = await callApi(
      `/orgs/${orgId}/invitations/${invitation.invitationId}`,
      { method: "DELETE" },
    );
    report(result, t("revoked", { email: invitation.email }));
  }

  const disabled = busy || !hydrated;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <LiveMessage
          id={STATUS_ID}
          role={status?.error ? "alert" : "status"}
          tone={status?.error ? "error" : "success"}
        >
          {status?.text}
        </LiveMessage>
      </div>
      <Card aria-labelledby="invite-title">
        <h2 id="invite-title" className="text-h2">
          {t("inviteTitle")}
        </h2>
        <form
          method="post"
          onSubmit={(event) => void invite(event)}
          className="flex flex-col gap-4"
          aria-busy={busy}
        >
          <label className="flex flex-col gap-2 text-label text-fg">
            {t("email")}
            <Input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              maxLength={320}
            />
          </label>
          <Fieldset legend={t("role")}>
            {(["staff", "admin"] as const).map((value) => (
              <Choice
                key={value}
                type="radio"
                name="role"
                value={value}
                checked={role === value}
                onChange={() => setRole(value)}
              >
                {t(`roles.${value}`)}
              </Choice>
            ))}
          </Fieldset>
          <Fieldset
            legend={t("scope")}
            disabled={role === "admin"}
            aria-describedby="venues-hint"
            className="disabled:opacity-60"
          >
            <p id="venues-hint" className="text-caption text-muted">
              {t("venuesHint")}
            </p>
            {(["all", "selected"] as const).map((value) => (
              <Choice
                key={value}
                type="radio"
                name="venueScope"
                value={value}
                checked={(role === "admin" ? "all" : scope) === value}
                onChange={() => setScope(value)}
              >
                {value === "all" ? t("allVenues") : t("selectedVenues")}
              </Choice>
            ))}
            {role === "staff" && scope === "selected" && (
              <ul className="flex flex-col pl-8">
                {venues.map((venue) => (
                  <li key={venue.venueId}>
                    <Choice
                      type="checkbox"
                      name="venueIds"
                      value={venue.venueId}
                    >
                      {venue.name}
                    </Choice>
                  </li>
                ))}
              </ul>
            )}
          </Fieldset>
          <label className="flex flex-col gap-2 text-label text-fg">
            {t("language")}
            <NativeSelect name="locale" defaultValue={defaultLocale}>
              {LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {t(`languages.${locale}`)}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Button type="submit" className="self-start" disabled={disabled}>
            {t("send")}
          </Button>
        </form>
      </Card>
      <Card aria-labelledby="pending-title">
        <h2 id="pending-title" className="text-h2">
          {t("pendingTitle")}
        </h2>
        {invitations.length === 0 ? (
          <p className="text-small text-muted">{t("none")}</p>
        ) : (
          <ul className="flex flex-col">
            {invitations.map((invitation) => (
              <li
                key={invitation.invitationId}
                className="flex flex-col gap-2 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center gap-2 text-small">
                  <span className="text-label break-all">
                    {t("item", {
                      email: invitation.email,
                      role: invitation.role,
                    })}
                  </span>
                  <span className="text-muted">
                    {t("itemVenues", { count: invitation.venueCount })}
                  </span>
                  {invitation.expired && (
                    <StatusBadge tone="warning">{t("expired")}</StatusBadge>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => void resend(invitation)}
                    aria-label={t("resendLabel", { email: invitation.email })}
                  >
                    {t("resend")}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => void revoke(invitation)}
                    aria-label={t("revokeLabel", { email: invitation.email })}
                  >
                    {t("revoke")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
