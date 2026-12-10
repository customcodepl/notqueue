import { describe, expect, it } from "vitest";

import { parseUserId } from "../auth/identity";
import {
  assertAuditActor,
  assertAuditRecord,
  isAuditAction,
} from "./audit-entry";

const ID = "4f1c2a3b-5d6e-4f70-8a9b-0c1d2e3f4a5b";

describe("isAuditAction", () => {
  it.each([
    "staff.invitation.created",
    "platform.organization.created",
    "gdpr.entry_data.erased",
  ])("accepts %s", (action) => {
    expect(isAuditAction(action)).toBe(true);
  });

  it.each([
    "staff.created",
    "staff.invitation.created.again",
    "Staff.invitation.created",
    "staff.invitation.",
    "staff invitation created",
    "",
  ])("rejects %j", (action) => {
    expect(isAuditAction(action)).toBe(false);
  });
});

describe("assertAuditRecord", () => {
  const valid = {
    action: "staff.invitation.created",
    target: { type: "invitation", id: ID },
  };

  it("accepts a record with or without a target ID and payload", () => {
    expect(() => assertAuditRecord(valid)).not.toThrow();
    expect(() =>
      assertAuditRecord({
        action: "platform.organizations.listed",
        target: { type: "organization" },
        payload: { count: 3 },
      }),
    ).not.toThrow();
  });

  it("rejects a malformed action", () => {
    expect(() => assertAuditRecord({ ...valid, action: "invited" })).toThrow(
      TypeError,
    );
  });

  it.each(["Invitation", "membership-venue", "venue_", ""])(
    "rejects the target type %j",
    (type) => {
      expect(() =>
        assertAuditRecord({ ...valid, target: { type, id: ID } }),
      ).toThrow(TypeError);
    },
  );

  it("rejects a target ID that isn't a UUID", () => {
    expect(() =>
      assertAuditRecord({ ...valid, target: { type: "invitation", id: "42" } }),
    ).toThrow(TypeError);
  });
});

describe("assertAuditActor", () => {
  it("accepts members, operators and kebab-case jobs", () => {
    const userId = parseUserId(ID);
    expect(() => assertAuditActor({ kind: "member", userId })).not.toThrow();
    expect(() => assertAuditActor({ kind: "operator", userId })).not.toThrow();
    expect(() =>
      assertAuditActor({ kind: "system", job: "retention-sweep" }),
    ).not.toThrow();
  });

  it.each(["Retention", "retention_sweep", "", "sweep-"])(
    "rejects the job name %j",
    (job) => {
      expect(() => assertAuditActor({ kind: "system", job })).toThrow(
        TypeError,
      );
    },
  );
});
