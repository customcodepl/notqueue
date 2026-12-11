import type { Locale } from "@/core/i18n/locale";
import { checkName } from "@/core/tenancy/organization";
import { isTimeZone } from "@/core/tenancy/time-zone";
import { isVenueSlug } from "@/core/tenancy/venue-slug";

import type { NewVenue } from "../ports/platform-unit-of-work";
import type { InvalidTenantError } from "./errors";

type FieldError = InvalidTenantError["errors"][number];

/** A venue as the operator enters it. */
export interface VenueInput {
  readonly name: string;
  readonly slug: string;
  readonly timezone: string;
  readonly defaultLocale: Locale;
}

export type CheckedVenue = Omit<NewVenue, "orgId">;

/**
 * The same errors for a request whose body is the venue itself (adding a
 * venue), where the API names the fields without the `venue.` prefix.
 */
export function asTopLevelFields(errors: readonly FieldError[]): FieldError[] {
  return errors.map(({ field, problem }) => ({
    field:
      field === "venue.name"
        ? "name"
        : field === "venue.slug"
          ? "slug"
          : field === "venue.timezone"
            ? "timezone"
            : field,
    problem,
  }));
}

/**
 * Checks a venue's fields and adds a problem per field to `errors`. Returns
 * the venue to create, with its name in the default locale only
 * (F-VENUE-LOCALES adds the others), or null when `errors` holds any problem.
 */
export function checkVenueInput(
  input: VenueInput,
  errors: FieldError[],
): CheckedVenue | null {
  const name = checkName(input.name);
  if (!name.ok) errors.push({ field: "venue.name", problem: name.problem });
  if (!isVenueSlug(input.slug)) {
    errors.push({ field: "venue.slug", problem: "invalid_slug" });
  }
  if (!isTimeZone(input.timezone)) {
    errors.push({ field: "venue.timezone", problem: "invalid_time_zone" });
  }
  if (!name.ok || errors.length > 0) return null;
  return {
    slug: input.slug,
    name: { [input.defaultLocale]: name.name },
    timezone: input.timezone,
    defaultLocale: input.defaultLocale,
  };
}
