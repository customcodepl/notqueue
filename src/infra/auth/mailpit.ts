// Test helper: the local stack's Mailpit inbox (port 54324), where Supabase
// Auth delivers sign-in and reset emails. Used by integration tests only.

export const MAILPIT_URL = "http://127.0.0.1:54324";

/** Waits for the newest email to `to` with `subject` in its subject, sent after `since`. */
export async function waitForEmail(
  to: string,
  subject: string,
  since: number,
): Promise<{ html: string }> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { ID: string; Subject: string; Created: string }[];
    };
    const match = messages.find(
      (m) => m.Subject.includes(subject) && Date.parse(m.Created) >= since,
    );
    if (match) {
      const full = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
      return { html: ((await full.json()) as { HTML: string }).HTML };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No "${subject}" email arrived`);
}

/** The link in an email, with HTML entities decoded. */
export function linkFrom(html: string, type: "magiclink" | "recovery"): URL {
  const match = html.match(
    new RegExp(`href="([^"]*token_hash=[^"]*type=${type})"`),
  );
  if (!match?.[1]) throw new Error("No link in the email");
  return new URL(match[1].replaceAll("&amp;", "&"));
}
