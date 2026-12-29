"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";

import { Button } from "@/ui/button";
import { FormActions, FormSection } from "@/ui/form-section";
import { Input, NativeSelect } from "@/ui/input";
import { Card, LiveMessage } from "@/ui/surface";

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

// One form, three sections; on success the organization's page opens and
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
      <LiveMessage role="alert" tone="error">
        {error}
      </LiveMessage>
      <Card className="gap-6">
        <FormSection
          title={t("organizationSection")}
          description={t("organizationSectionHint")}
        >
          <Field id="name" label={t("name")} problem={fields.name}>
            {(props) => (
              <Input
                {...props}
                name="name"
                required
                maxLength={120}
                autoComplete="organization"
              />
            )}
          </Field>
        </FormSection>
        <FormSection
          title={t("venueSection")}
          description={t("venueSectionHint")}
        >
          <Field
            id="venueName"
            label={t("venueName")}
            problem={fields["venue.name"]}
          >
            {(props) => (
              <Input {...props} name="venueName" required maxLength={120} />
            )}
          </Field>
          <Field
            id="slug"
            label={t("slug")}
            hint={t("slugHint")}
            problem={fields["venue.slug"]}
          >
            {(props) => (
              <Input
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
            id="defaultLocale"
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
        </FormSection>
        <FormSection
          title={t("adminSection")}
          description={t("adminSectionHint")}
        >
          <Field
            id="adminEmail"
            label={t("email")}
            problem={fields["admin.email"]}
          >
            {(props) => (
              <Input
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
              <NativeSelect
                {...props}
                name="adminLocale"
                defaultValue={defaultLocale}
              >
                {languageOptions}
              </NativeSelect>
            )}
          </Field>
        </FormSection>
      </Card>
      <FormActions>
        <Button asChild variant="secondary">
          <Link href="/platform">{t("cancel")}</Link>
        </Button>
        <Button type="submit" disabled={busy || !hydrated}>
          {t("create")}
        </Button>
      </FormActions>
    </form>
  );
}
