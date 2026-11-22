/**
 * Where to send the user after signing in: a same-origin page path only, so a
 * crafted link can't redirect to another site or to the API. Anything else
 * falls back to `fallback`.
 */
export function sanitizeNextPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value.length > 512) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (/[\\\s\u0000-\u001f]/.test(value)) return fallback;
  const path = value.split(/[?#]/, 1)[0] ?? "";
  if (path === "/api" || path.startsWith("/api/")) return fallback;
  return value;
}
