import { RowDataPacket } from "mysql2";

import { credentialVersion } from "./auth-token.js";
import { dbPool } from "./db/pool.js";

export type AccountantAccess = {
  adminAccess: boolean;
};

// Returns null when the accountant is missing, deactivated, or its token predates a password reset.
export async function findActiveAccountantAccess(
  email: string,
  version: string | undefined
): Promise<AccountantAccess | null> {
  const [rows] = await dbPool.query<RowDataPacket[]>(
    `SELECT password_hash AS passwordHash, has_admin_access AS hasAdminAccess
       FROM accountant_accounts
      WHERE email = ? AND is_active = 1
      LIMIT 1`,
    [email]
  );
  const row = rows[0] as { passwordHash: string; hasAdminAccess: number } | undefined;
  if (!row || !version || credentialVersion(row.passwordHash) !== version) {
    return null;
  }
  return { adminAccess: Boolean(row.hasAdminAccess) };
}
