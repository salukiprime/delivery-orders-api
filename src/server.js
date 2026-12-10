import { createApp } from "./app.js";
import { createPrisma } from "./config/database.js";
import { readConfig } from "./config/env.js";

const config = readConfig();
const prisma = createPrisma(config.DATABASE_URL);
const app = createApp({ prisma, jwtSecret: config.JWT_SECRET });

const server = app.listen(config.PORT, "127.0.0.1", () => {
  console.log(`Служба доставки запущена: http://127.0.0.1:${config.PORT}`);
});

server.on("error", async (error) => {
  console.error(`Не удалось запустить API: ${error.code ?? error.name}`);
  process.exitCode = 1;
  await prisma.$disconnect();
});

function shutdown() {
  server.close(async (error) => {
    await prisma.$disconnect();
    if (error) process.exitCode = 1;
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
