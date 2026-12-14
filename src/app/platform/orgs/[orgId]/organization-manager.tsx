"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";

import {
  callApi,
  errorMessageCode,
  type ApiCallResult,
} from "../../../_auth/api-client";
import { useHydrated } from "../../../_auth/use-hydrated";
import {
  clearCreatedFlash,
  readCreatedFlash,
} from "../../_console/created-flash";
import { Field } from "../../_console/field";
import {
  fieldErrorsOf,
  hasFieldErrors,
  type FieldErrors,
} from "../../_console/field-errors";

type Status = "active" | "suspended";

export interface ConsoleVenue {
  venueId: string;
  slug: string;
  name: string;
  timezone: string;
  status: Status;
}

export interface ConsoleInvitation {
  invitationId: string;
  email: string;
  expired: boolean;
}

type Form = "retention" | "venue" | "invite";

const DEFAULT_TIME_ZONE = "Europe/Warsaw";
const noSubscribe = () => () => {};

// Status, retention, venues and invitations of one organization. Each change
// goes through `/api/v1` and then re-renders the server page, which reads
// the organization again.
export function OrganizationManager({
  orgId,
  status,
  retentionDays,
  defaultLocale,
  timeZones,
  venues,
  invitations,
}: {
  orgId: string;
  status: Status;
  retentionDays: number;
  defaultLocale: Locale;
  timeZones: readonly string[];
  venues: ConsoleVenue[];
  invitations: ConsoleInvitation[];
}) {
  const t = useTranslations("platform");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const [fields, setFields] = useState<{ form: Form; errors: FieldErrors }>({
    form: "retention",
    errors: {},
  });

  // Set by the new-organization form in this tab; shown until the first change.
  const createdFor = useSyncExternalStore(
    noSubscribe,
    () => readCreatedFlash(orgId),
    () => null,
  );
  const shown =
    message ??
    (createdFor
      ? { text: t("invitationSent", { email: createdFor }), error: false }
      : null);

  const problem = (form: Form, field: string) =>
    fields.form === form ? fields.errors[field] : undefined;

  async function run(
    form: Form | null,
    call: () => Promise<ApiCallResult>,
    success: string,
  ): Promise<boolean> {
    clearCreatedFlash();
    setBusy(true);
    setMessage(null);
    setFields({ form: form ?? "retention", errors: {} });
    const result = await call();
    setBusy(false);
    if (result.ok) {
      setMessage({ text: success, error: false });
      router.refresh();
      return true;
    }
    const errors = fieldErrorsOf(result);
    if (form && hasFieldErrors(errors)) {
      setFields({ form, errors });
      setMessage({ text: t("formHasErrors"), error: true });
    } else {
      setMessage({ text: tErrors(errorMessageCode(result.code)), error: true });
    }
    return false;
  }

  const base = `/platform/organizations/${orgId}`;

  function setStatus(next: Status) {
    void run(
      null,
      () => callApi(base, { method: "PATCH", body: { status: next } }),
      next === "suspended" ? t("suspended") : t("reactivated"),
    );
  }

  async function saveRetention(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(
      "retention",
      () =>
        callApi(base, {
          method: "PATCH",
          body: { retentionDays: Number(form.get("retentionDays")) },
        }),
      t("saved"),
    );
  }

  async function addVenue(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const added = await run(
      "venue",
      () =>
        callApi(`${base}/venues`, {
          method: "POST",
          body: {
            name: text("name"),
            slug: text("slug"),
            timezone: text("timezone"),
            defaultLocale: text("defaultLocale"),
          },
        }),
      t("venueAdded"),
    );
    if (added) formElement.reset();
  }

  function setVenueStatus(venue: ConsoleVenue, next: Status) {
    void run(
      null,
      () =>
        callApi(`${base}/venues/${venue.venueId}`, {
          method: "PATCH",
          body: { status: next },
        }),
      next === "suspended" ? t("suspended") : t("reactivated"),
    );
  }

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const email = String(form.get("email") ?? "").trim();
    const sent = await run(
      "invite",
      () =>
        callApi(`${base}/invitations`, {
          method: "POST",
          body: { email, locale: form.get("locale") },
        }),
      t("invitationSent", { email }),
    );
    if (sent) formElement.reset();
  }

  function resend(invitation: ConsoleInvitation) {
    void run(
      null,
      () =>
        callApi(`${base}/invitations/${invitation.invitationId}/resend`, {
          method: "POST",
        }),
      t("resent", { email: invitation.email }),
    );
  }

  function revoke(invitation: ConsoleInvitation) {
    void run(
      null,
      () =>
        callApi(`${base}/invitations/${invitation.invitationId}`, {
          method: "DELETE",
        }),
      t("revoked", { email: invitation.email }),
    );
  }

  const disabled = busy || !hydrated;
  const languageOptions = LOCALES.map((locale) => (
    <option key={locale} value={locale}>
      {t(`languages.${locale}`)}
    </option>
  ));

  return (
    <div className="flex flex-col gap-8">
      <p role={shown?.error ? "alert" : "status"}>{shown?.text}</p>

      <section aria-labelledby="status-title" className="flex flex-col gap-2">
        <h2 id="status-title">{t("statusSection")}</h2>
        <p>{t("status", { status })}</p>
        <div>
          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              setStatus(status === "active" ? "suspended" : "active")
            }
          >
            {status === "active" ? t("suspend") : t("reactivate")}
          </button>
        </div>
      </section>

      <section
        aria-labelledby="retention-title"
        className="flex flex-col gap-2"
      >
        <h2 id="retention-title">{t("retentionSection")}</h2>
        <form
          method="post"
          onSubmit={(event) => void saveRetention(event)}
          className="flex flex-col gap-4"
          aria-busy={busy}
          noValidate
        >
          <Field
            id="retentionDays"
            label={t("retentionDays")}
            hint={t("retentionHint")}
            problem={problem("retention", "retentionDays")}
          >
            {(props) => (
              <input
                {...props}
                key={retentionDays}
                name="retentionDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                step={1}
                required
                defaultValue={retentionDays}
              />
            )}
          </Field>
          <div>
            <button type="submit" disabled={disabled}>
              {t("save")}
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="venues-title" className="flex flex-col gap-4">
        <h2 id="venues-title">{t("venuesSection")}</h2>
        <ul className="flex flex-col gap-4">
          {venues.map((venue) => (
            <li key={venue.venueId} className="flex flex-col gap-1">
              <h3>{venue.name}</h3>
              <p>
                {venue.slug} · {venue.timezone} ·{" "}
                {t("venueStatus", { status: venue.status })}
              </p>
              <div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    setVenueStatus(
                      venue,
                      venue.status === "active" ? "suspended" : "active",
                    )
                  }
                >
                  {venue.status === "active" ? t("suspend") : t("reactivate")}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <form
          method="post"
          onSubmit={(event) => void addVenue(event)}
          className="flex flex-col gap-4"
          aria-labelledby="add-venue-title"
          aria-busy={busy}
          noValidate
        >
          <h3 id="add-venue-title">{t("addVenue")}</h3>
          <Field
            id="venue-name"
            label={t("venueName")}
            problem={problem("venue", "name")}
          >
            {(props) => (
              <input {...props} name="name" required maxLength={120} />
            )}
          </Field>
          <Field
            id="venue-slug"
            label={t("slug")}
            hint={t("slugHint")}
            problem={problem("venue", "slug")}
          >
            {(props) => (
              <input
                {...props}
                name="slug"
                required
                minLength={3}
                maxLength={50}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            )}
          </Field>
          <Field
            id="venue-timezone"
            label={t("timezone")}
            problem={problem("venue", "timezone")}
          >
            {(props) => (
              <select
                {...props}
                name="timezone"
                defaultValue={DEFAULT_TIME_ZONE}
              >
                {timeZones.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            id="venue-locale"
            label={t("defaultLocale")}
            problem={undefined}
          >
            {(props) => (
              <select
                {...props}
                name="defaultLocale"
                defaultValue={defaultLocale}
              >
                {languageOptions}
              </select>
            )}
          </Field>
          <div>
            <button type="submit" disabled={disabled}>
              {t("addVenue")}
            </button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="invitations-title"
        className="flex flex-col gap-4"
      >
        <h2 id="invitations-title">{t("invitationsSection")}</h2>
        {invitations.length === 0 ? (
          <p>{t("noInvitations")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {invitations.map((invitation) => (
              <li key={invitation.invitationId} className="flex flex-col gap-2">
                <p>
                  {invitation.email}
                  {invitation.expired && ` · ${t("expired")}`}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => resend(invitation)}
                    aria-label={t("resendLabel", { email: invitation.email })}
                  >
                    {t("resend")}
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => revoke(invitation)}
                    aria-label={t("revokeLabel", { email: invitation.email })}
                  >
                    {t("revoke")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <form
          method="post"
          onSubmit={(event) => void invite(event)}
          className="flex flex-col gap-4"
          aria-labelledby="invite-title"
          aria-busy={busy}
          noValidate
        >
          <h3 id="invite-title">{t("inviteAdmin")}</h3>
          <Field
            id="invite-email"
            label={t("email")}
            problem={problem("invite", "email")}
          >
            {(props) => (
              <input
                {...props}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="off"
                required
                maxLength={320}
              />
            )}
          </Field>
          <Field
            id="invite-locale"
            label={t("emailLocale")}
            problem={undefined}
          >
            {(props) => (
              <select {...props} name="locale" defaultValue={defaultLocale}>
                {languageOptions}
              </select>
            )}
          </Field>
          <div>
            <button type="submit" disabled={disabled}>
              {t("send")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
