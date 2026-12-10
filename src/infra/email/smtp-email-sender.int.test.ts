import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { EmailUnavailableError } from "@/application/ports/email-sender";
import { waitForEmail } from "@/infra/auth/mailpit";

import { LOCAL_EMAIL_FROM, LOCAL_SMTP_URL } from "./env";
import { smtpEmailSender } from "./smtp-email-sender";

// The SMTP adapter (ADR-0037) against the local stack's Mailpit.

describe("smtpEmailSender", () => {
  it("delivers an email with both parts to Mailpit", async () => {
    const to = `smtp-${randomUUID().slice(0, 8)}@test.local`;
    const since = Date.now() - 1000;
    await smtpEmailSender({
      smtpUrl: LOCAL_SMTP_URL,
      from: LOCAL_EMAIL_FROM,
    }).send({
      to,
      subject: "Hello from the adapter",
      text: "plain",
      html: "<p>html part</p>",
    });
    const { html } = await waitForEmail(to, "Hello from the adapter", since);
    expect(html).toContain("html part");
  });

  it("fails as unavailable when the server can't be reached", async () => {
    const sender = smtpEmailSender({
      smtpUrl: "smtp://127.0.0.1:1",
      from: LOCAL_EMAIL_FROM,
    });
    await expect(
      sender.send({ to: "a@test.local", subject: "s", text: "t", html: "h" }),
    ).rejects.toThrow(EmailUnavailableError);
  });

  it("fails as unavailable when sending isn't configured", async () => {
    await expect(
      smtpEmailSender(null).send({
        to: "a@test.local",
        subject: "s",
        text: "t",
        html: "h",
      }),
    ).rejects.toThrow(EmailUnavailableError);
  });
});
