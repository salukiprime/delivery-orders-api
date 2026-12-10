import { signAccessToken } from "../middleware/auth.js";
import { login, register } from "../services/auth.js";

export function authController(prisma, secret) {
  return {
    async register(req, res) {
      const user = await register(prisma, res.locals.body);
      res.status(201).json({ user });
    },
    async login(req, res) {
      const user = await login(prisma, res.locals.body);
      res.set("Cache-Control", "no-store").json({ accessToken: signAccessToken(user, secret), user });
    },
  };
}
