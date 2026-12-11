"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";

import { callApi, errorMessageCode } from "../../../_auth/api-client";
import { useHydrated } from "../../../_auth/use-hydrated";
import { saveCreatedFlash } from "../../_console/created-flash";
import { Field } from "../../_console/field";
import {
  fieldErrorsOf,
  hasFieldErrors,
  type FieldErrors,
} from "../../_console/field-errors";

const DEFAULT_TIME_ZONE = "Europe/Warsaw";

// One form, three fieldsets; on success the organization's page opens and
// says where the invitation went.
export function NewOrganizationForm({
  defaultLocale,
  timeZones,
}: {
  defaultLocale: Locale;
  timeZones: readonly string[];
}) {
  const t = useTranslations("platform");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const email = text("adminEmail");
    setBusy(true);
    setError(null);
    setFields({});
    const result = await callApi("/platform/organizations", {
      method: "POST",
      body: {
        name: text("name"),
        venue: {
          name: text("venueName"),
          slug: text("slug"),
          timezone: text("timezone"),
          defaultLocale: text("defaultLocale"),
        },
        admin: { email, locale: text("adminLocale") },
      },
    });
    if (result.ok) {
      const { orgId } = result.data as { orgId: string };
      saveCreatedFlash({ orgId, email });
      router.push(`/platform/orgs/${orgId}`);
      return;
    }
    setBusy(false);
    const errors = fieldErrorsOf(result);
    if (hasFieldErrors(errors)) {
      setFields(errors);
      setError(t("formHasErrors"));
    } else {
      setError(tErrors(errorMessageCode(result.code)));
    }
  }

  const languageOptions = LOCALES.map((locale) => (
    <option key={locale} value={locale}>
      {t(`languages.${locale}`)}
    </option>
  ));

  return (
    <form
      method="post"
      onSubmit={(event) => void create(event)}
      className="flex flex-col gap-6"
      aria-busy={busy}
      noValidate
    >
      <p role="alert">{error}</p>
      <fieldset className="flex flex-col gap-4">
        <legend>{t("organizationSection")}</legend>
        <Field id="name" label={t("name")} problem={fields.name}>
          {(props) => (
            <input
              {...props}
              name="name"
              required
              maxLength={120}
              autoComplete="organization"
            />
          )}
        </Field>
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend>{t("venueSection")}</legend>
        <Field
          id="venueName"
          label={t("venueName")}
          problem={fields["venue.name"]}
        >
          {(props) => (
            <input {...props} name="venueName" required maxLength={120} />
          )}
        </Field>
        <Field
          id="slug"
          label={t("slug")}
          hint={t("slugHint")}
          problem={fields["venue.slug"]}
        >
          {(props) => (
            <input
              {...props}
              name="slug"
              required
              minLength={3}
              maxLength={50}
              pattern="[a-z0-9][a-z0-9\-]{1,48}[a-z0-9]"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          )}
        </Field>
        <Field
          id="timezone"
          label={t("timezone")}
          problem={fields["venue.timezone"]}
        >
          {(props) => (
            <select {...props} name="timezone" defaultValue={DEFAULT_TIME_ZONE}>
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="defaultLocale"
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
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend>{t("adminSection")}</legend>
        <Field
          id="adminEmail"
          label={t("email")}
          problem={fields["admin.email"]}
        >
          {(props) => (
            <input
              {...props}
              name="adminEmail"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              maxLength={320}
            />
          )}
        </Field>
        <Field id="adminLocale" label={t("emailLocale")} problem={undefined}>
          {(props) => (
            <select {...props} name="adminLocale" defaultValue={defaultLocale}>
              {languageOptions}
            </select>
          )}
        </Field>
      </fieldset>
      <button type="submit" disabled={busy || !hydrated}>
        {t("create")}
      </button>
    </form>
  );
}
