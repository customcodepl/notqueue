"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";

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
    <div className="flex flex-col gap-6">
      <p id={STATUS_ID} role={status?.error ? "alert" : "status"}>
        {status?.text}
      </p>
      <section aria-labelledby="invite-title" className="flex flex-col gap-4">
        <h2 id="invite-title">{t("inviteTitle")}</h2>
        <form
          method="post"
          onSubmit={(event) => void invite(event)}
          className="flex flex-col gap-4"
          aria-busy={busy}
        >
          <label className="flex flex-col gap-1">
            {t("email")}
            <input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              maxLength={320}
            />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend>{t("role")}</legend>
            {(["staff", "admin"] as const).map((value) => (
              <label key={value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="role"
                  value={value}
                  checked={role === value}
                  onChange={() => setRole(value)}
                />
                {t(`roles.${value}`)}
              </label>
            ))}
          </fieldset>
          <fieldset
            className="flex flex-col gap-2"
            disabled={role === "admin"}
            aria-describedby="venues-hint"
          >
            <legend>{t("scope")}</legend>
            <p id="venues-hint">{t("venuesHint")}</p>
            {(["all", "selected"] as const).map((value) => (
              <label key={value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="venueScope"
                  value={value}
                  checked={(role === "admin" ? "all" : scope) === value}
                  onChange={() => setScope(value)}
                />
                {value === "all" ? t("allVenues") : t("selectedVenues")}
              </label>
            ))}
            {role === "staff" && scope === "selected" && (
              <ul className="flex flex-col gap-2 pl-6">
                {venues.map((venue) => (
                  <li key={venue.venueId}>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="venueIds"
                        value={venue.venueId}
                      />
                      {venue.name}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
          <label className="flex flex-col gap-1">
            {t("language")}
            <select name="locale" defaultValue={defaultLocale}>
              {LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {t(`languages.${locale}`)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={disabled}>
            {t("send")}
          </button>
        </form>
      </section>
      <section aria-labelledby="pending-title" className="flex flex-col gap-4">
        <h2 id="pending-title">{t("pendingTitle")}</h2>
        {invitations.length === 0 ? (
          <p>{t("none")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {invitations.map((invitation) => (
              <li key={invitation.invitationId} className="flex flex-col gap-2">
                <p>
                  {t("item", {
                    email: invitation.email,
                    role: invitation.role,
                  })}
                  {" · "}
                  {t("itemVenues", { count: invitation.venueCount })}
                  {invitation.expired && ` · ${t("expired")}`}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void resend(invitation)}
                    aria-label={t("resendLabel", { email: invitation.email })}
                  >
                    {t("resend")}
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void revoke(invitation)}
                    aria-label={t("revokeLabel", { email: invitation.email })}
                  >
                    {t("revoke")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
