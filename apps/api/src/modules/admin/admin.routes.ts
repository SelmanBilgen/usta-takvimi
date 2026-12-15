import { NextFunction, Request, Response, Router } from "express";

import { findActiveAccountantAccess } from "../../shared/accountant-access.js";
import { createAccessToken, verifyAccessToken } from "../../shared/auth-token.js";
import { ForbiddenError, UnauthorizedError } from "../../shared/errors/app-error.js";

export const adminRouter = Router();

// finance: admin or any active accountant.
// admin: admin, or an accountant the admin granted admin access.
// superAdmin: admin only (accountant account management).
type AccessLevel = "finance" | "admin" | "superAdmin";

export function requireAdminAuth(req: Request, _res: Response, next: NextFunction) {
  if (req.path === "/login") {
    return next();
  }
  return requireAccess(req, next, "admin");
}

export function requireAdminOrAccountantAuth(req: Request, _res: Response, next: NextFunction) {
  return requireAccess(req, next, "finance");
}

// Accountants can read management and request data; changing it needs admin access.
export function requireAdminOrAccountantReadAuth(req: Request, _res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD") {
    return requireAccess(req, next, "finance");
  }
  return requireAccess(req, next, "admin");
}

export function requireSuperAdminAuth(req: Request, _res: Response, next: NextFunction) {
  return requireAccess(req, next, "superAdmin");
}

function requireAccess(req: Request, next: NextFunction, level: AccessLevel) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(new UnauthorizedError("Admin authentication required"));
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const identity = verifyAccessToken(token);
  if (!identity || (identity.role !== "admin" && identity.role !== "accountant")) {
    return next(new UnauthorizedError("Invalid admin token"));
  }

  if (identity.role === "admin") {
    return next();
  }

  if (level === "superAdmin") {
    return next(new ForbiddenError("Bu işlem yalnızca yönetici tarafından yapılabilir"));
  }

  // Deactivated accounts and tokens issued before a password reset are rejected on every request.
  return findActiveAccountantAccess(identity.subject, identity.credentialVersion)
    .then((access) => {
      if (!access) {
        return next(new UnauthorizedError("Invalid admin token"));
      }
      if (level === "admin" && !access.adminAccess) {
        return next(new ForbiddenError("Bu işlem için yönetici yetkisi gerekir"));
      }
      return next();
    })
    .catch(next);
}

adminRouter.post("/login", (req, res, next) => {
  const { username, password } = req.body ?? {};
  const expectedUsername = process.env.ADMIN_USERNAME ?? "admin";
  const expectedPassword = process.env.ADMIN_PASSWORD ?? "admin123";
  if (username !== expectedUsername || password !== expectedPassword) {
    return next(new UnauthorizedError("Invalid admin credentials"));
  }
  return res.json({
    token: createAccessToken({ role: "admin", subject: expectedUsername }),
    username: expectedUsername,
    role: "admin"
  });
});
