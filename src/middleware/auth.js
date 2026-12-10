import jwt from "jsonwebtoken";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { Role } from "../generated/prisma/enums.ts";

const issuer = "delivery-orders-api";
const audience = "delivery-orders";
const claimsSchema = z.object({ sub: z.uuid(), role: z.enum(Role), exp: z.number().int() });

export function signAccessToken(user, secret) {
  return jwt.sign({ role: user.role }, secret, {
    algorithm: "HS256",
    issuer,
    audience,
    subject: user.id,
    expiresIn: "1h",
  });
}

export function requireAuth(secret) {
  return (req, res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(req.get("Authorization") ?? "")?.[1];

    if (!token) {
      return next(new ApiError(401, "AUTH_REQUIRED", "Передайте токен в заголовке Authorization."));
    }

    try {
      const payload = jwt.verify(token, secret, { algorithms: ["HS256"], issuer, audience });
      const claims = claimsSchema.parse(payload);
      req.user = { id: claims.sub, role: claims.role };
    } catch {
      return next(new ApiError(401, "INVALID_TOKEN", "Токен недействителен или истёк."));
    }

    next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, "FORBIDDEN", "Для этого действия недостаточно прав."));
    }

    next();
  };
}
