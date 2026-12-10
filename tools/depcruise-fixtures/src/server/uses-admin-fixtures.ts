// Violation: auth-admin-fixtures-outside-seed-and-tests. The composition
// root may wire infra/auth, but not the seed and test helpers.
import { resetPassword } from "../infra/auth/admin-fixtures";

export const wired = resetPassword;
