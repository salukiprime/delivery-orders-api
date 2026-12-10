import { fileURLToPath } from "node:url";
import express from "express";
import { handleError, notFound } from "./middleware/errors.js";
import { createApiRouter } from "./routes/api.js";

const publicDirectory = fileURLToPath(new URL("../public/", import.meta.url));

export function createApp({ prisma, jwtSecret }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));
  app.use("/api", createApiRouter(prisma, jwtSecret));
  app.use(express.static(publicDirectory, {
    setHeaders(res) {
      res.setHeader("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
  }));
  app.use(notFound);
  app.use(handleError);
  return app;
}
