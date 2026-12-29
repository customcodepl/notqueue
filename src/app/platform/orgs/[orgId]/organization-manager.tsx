"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";

import { Button } from "@/ui/button";
import { Input, NativeSelect } from "@/ui/input";
import { Card, LiveMessage, StatusBadge } from "@/ui/surface";
import { Table, Td, Th } from "@/ui/table";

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
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <LiveMessage
          role={shown?.error ? "alert" : "status"}
          tone={shown?.error ? "error" : "success"}
        >
          {shown?.text}
        </LiveMessage>
      </div>

      <Card aria-labelledby="status-title">
        <h2 id="status-title" className="text-h2">
          {t("statusSection")}
        </h2>
        <p className="text-body">
          <StatusBadge tone={status === "active" ? "served" : "warning"}>
            {t("status", { status })}
          </StatusBadge>
        </p>
        <Button
          variant={status === "active" ? "destructive" : "primary"}
          className="self-start"
          disabled={disabled}
          onClick={() =>
            setStatus(status === "active" ? "suspended" : "active")
          }
        >
          {status === "active" ? t("suspend") : t("reactivate")}
        </Button>
      </Card>

      <Card aria-labelledby="retention-title">
        <h2 id="retention-title" className="text-h2">
          {t("retentionSection")}
        </h2>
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
              <Input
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
          <Button type="submit" className="self-start" disabled={disabled}>
            {t("save")}
          </Button>
        </form>
      </Card>

      <Card aria-labelledby="venues-title" className="lg:col-span-2">
        <h2 id="venues-title" className="text-h2">
          {t("venuesSection")}
        </h2>
        <Table>
          <thead>
            <tr>
              <Th>{t("venueName")}</Th>
              <Th>{t("slug")}</Th>
              <Th>{t("timezone")}</Th>
              <Th>{t("columns.status")}</Th>
              <Th>
                <span className="sr-only">{t("columns.actions")}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {venues.map((venue) => (
              <tr key={venue.venueId}>
                <Th scope="row">{venue.name}</Th>
                <Td className="whitespace-nowrap">{venue.slug}</Td>
                <Td>{venue.timezone}</Td>
                <Td>
                  <StatusBadge
                    tone={venue.status === "active" ? "served" : "warning"}
                  >
                    {t("venueStatus", { status: venue.status })}
                  </StatusBadge>
                </Td>
                <Td className="text-right">
                  <Button
                    variant="secondary"
                    disabled={disabled}
                    aria-label={t(
                      venue.status === "active"
                        ? "suspendVenueLabel"
                        : "reactivateVenueLabel",
                      { venue: venue.name },
                    )}
                    onClick={() =>
                      setVenueStatus(
                        venue,
                        venue.status === "active" ? "suspended" : "active",
                      )
                    }
                  >
                    {venue.status === "active" ? t("suspend") : t("reactivate")}
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <form
          method="post"
          onSubmit={(event) => void addVenue(event)}
          className="flex flex-col gap-4 border-t border-border pt-6"
          aria-labelledby="add-venue-title"
          aria-busy={busy}
          noValidate
        >
          <h3 id="add-venue-title" className="text-title">
            {t("addVenue")}
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              id="venue-name"
              label={t("venueName")}
              problem={problem("venue", "name")}
            >
              {(props) => (
                <Input {...props} name="name" required maxLength={120} />
              )}
            </Field>
            <Field
              id="venue-slug"
              label={t("slug")}
              hint={t("slugHint")}
              problem={problem("venue", "slug")}
            >
              {(props) => (
                <Input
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
                <NativeSelect
                  {...props}
                  name="timezone"
                  defaultValue={DEFAULT_TIME_ZONE}
                >
                  {timeZones.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field
              id="venue-locale"
              label={t("defaultLocale")}
              problem={undefined}
            >
              {(props) => (
                <NativeSelect
                  {...props}
                  name="defaultLocale"
                  defaultValue={defaultLocale}
                >
                  {languageOptions}
                </NativeSelect>
              )}
            </Field>
          </div>
          <Button type="submit" className="self-start" disabled={disabled}>
            {t("addVenue")}
          </Button>
        </form>
      </Card>

      <Card aria-labelledby="invitations-title" className="lg:col-span-2">
        <h2 id="invitations-title" className="text-h2">
          {t("invitationsSection")}
        </h2>
        {invitations.length === 0 ? (
          <p className="text-body text-muted">{t("noInvitations")}</p>
        ) : (
          <ul className="flex flex-col">
            {invitations.map((invitation) => (
              <li
                key={invitation.invitationId}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 first:pt-0 last:border-b-0"
              >
                <div className="flex flex-wrap items-center gap-2 text-body">
                  <span className="break-all">{invitation.email}</span>
                  {invitation.expired && (
                    <StatusBadge tone="warning">{t("expired")}</StatusBadge>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => resend(invitation)}
                    aria-label={t("resendLabel", { email: invitation.email })}
                  >
                    {t("resend")}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => revoke(invitation)}
                    aria-label={t("revokeLabel", { email: invitation.email })}
                  >
                    {t("revoke")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <form
          method="post"
          onSubmit={(event) => void invite(event)}
          className="flex flex-col gap-4 border-t border-border pt-6"
          aria-labelledby="invite-title"
          aria-busy={busy}
          noValidate
        >
          <h3 id="invite-title" className="text-title">
            {t("inviteAdmin")}
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              id="invite-email"
              label={t("email")}
              problem={problem("invite", "email")}
            >
              {(props) => (
                <Input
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
                <NativeSelect
                  {...props}
                  name="locale"
                  defaultValue={defaultLocale}
                >
                  {languageOptions}
                </NativeSelect>
              )}
            </Field>
          </div>
          <Button type="submit" className="self-start" disabled={disabled}>
            {t("send")}
          </Button>
        </form>
      </Card>
    </div>
  );
}
