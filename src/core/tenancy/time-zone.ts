// Venue timezones are IANA names such as `Europe/Warsaw`, never fixed
// offsets (CLAUDE.md "Time").

let zones: ReadonlySet<string> | undefined;

/** The canonical IANA zones the runtime knows, plus `UTC`, without `Etc/` offsets. */
function knownZones(): ReadonlySet<string> {
  zones ??= new Set([
    "UTC",
    ...Intl.supportedValuesOf("timeZone").filter(
      (zone) => !zone.startsWith("Etc/"),
    ),
  ]);
  return zones;
}

/** `Area/Location`, case as in the tz database; rules out offsets and `CET`-style names. */
const AREA_LOCATION = /^[A-Z][A-Za-z_]*(\/[A-Za-z0-9_+-]+)+$/;

function runtimeKnows(value: string): boolean {
  try {
    // Validates the zone name only; nothing is formatted.
    // eslint-disable-next-line no-restricted-syntax
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Accepts a canonical zone, or an IANA alias the runtime resolves (such as
 * `Asia/Kolkata` or `Europe/Kyiv`), in its exact case.
 */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (knownZones().has(value)) return true;
  return (
    AREA_LOCATION.test(value) &&
    !value.startsWith("Etc/") &&
    runtimeKnows(value)
  );
}

/** The canonical zones, sorted, for a picker. */
export function timeZones(): readonly string[] {
  return [...knownZones()].sort();
}
