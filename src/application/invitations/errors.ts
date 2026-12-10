import type { PasswordProblem } from "@/core/auth/password-policy";
import type { TermsProblem } from "@/core/invitations/invitation";

// Invitation failures (F-AUTH-INVITES). Use cases throw them; the API maps
// each to a problem code. None carries an address, a token or an ID.

/** The terms are invalid, or a selected venue isn't the organization's: 400 `validation_failed`. */
export class InvalidInvitationError extends Error {
  constructor(
    readonly problem: TermsProblem | "unknown_venue" | "password_required",
  ) {
    super(`Invalid invitation: ${problem}`);
    this.name = "InvalidInvitationError";
  }
}

/** No invitation with that token in that organization, or no such ID: 404 `invitation_not_found`. */
export class InvitationNotFoundError extends Error {
  constructor() {
    super("Invitation not found");
    this.name = "InvitationNotFoundError";
  }
}

/** The invitation is past its expiry: 410 `invitation_expired`. */
export class InvitationExpiredError extends Error {
  constructor() {
    super("Invitation expired");
    this.name = "InvitationExpiredError";
  }
}

/** The invitation was accepted or revoked: 410 `invitation_closed`. */
export class InvitationClosedError extends Error {
  constructor() {
    super("Invitation closed");
    this.name = "InvitationClosedError";
  }
}

/** The address already has an open invitation to the organization: 409 `invitation_pending`. */
export class InvitationPendingError extends Error {
  constructor() {
    super("An invitation to this address is pending");
    this.name = "InvitationPendingError";
  }
}

/** The organization has the most open invitations it may have: 409 `invitation_limit_reached`. */
export class InvitationLimitError extends Error {
  constructor() {
    super("Too many pending invitations");
    this.name = "InvitationLimitError";
  }
}

/** The person is already a member of the organization: 409 `already_member`. */
export class AlreadyMemberError extends Error {
  constructor() {
    super("Already a member");
    this.name = "AlreadyMemberError";
  }
}

/** Signed in as an address other than the invited one: 403 `invitation_email_mismatch`. */
export class InvitationEmailMismatchError extends Error {
  constructor() {
    super("Signed in as another address");
    this.name = "InvitationEmailMismatchError";
  }
}

/** The address has an account, so the invitee must sign in first: 401 `unauthenticated`. */
export class SignInRequiredError extends Error {
  constructor() {
    super("Sign in to accept");
    this.name = "SignInRequiredError";
  }
}

/** The account was created meanwhile (a race): 409 `account_exists`. */
export class AccountExistsError extends Error {
  constructor() {
    super("The address has an account");
    this.name = "AccountExistsError";
  }
}

/** The password fails the policy: 400 `validation_failed` with the rule, as `PUT /me/password`. */
export class WeakPasswordError extends Error {
  constructor(readonly problem: PasswordProblem | "weak_password") {
    super(`Weak password: ${problem}`);
    this.name = "WeakPasswordError";
  }
}
