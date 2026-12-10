import "dotenv/config";
import { createPrisma } from "../src/config/database.js";
import { Role } from "../src/generated/prisma/enums.ts";
import { hashPassword } from "../src/services/auth.js";
import { emailSchema, newPasswordSchema } from "../src/validation/schemas.js";

const couriers = [
  { name: "Алия Садыкова", phone: "+77000000001" },
  { name: "Тимур Омаров", phone: "+77000000002" },
];

async function seed() {
  const email = emailSchema.safeParse(process.env.SEED_ADMIN_EMAIL);
  const password = newPasswordSchema.safeParse(process.env.SEED_ADMIN_PASSWORD);

  if (!email.success || !password.success) {
    throw new Error("Задайте SEED_ADMIN_EMAIL и SEED_ADMIN_PASSWORD (от 8 до 128 символов).");
  }

  if (!process.env.DATABASE_URL) throw new Error("Задайте DATABASE_URL.");
  const prisma = createPrisma(process.env.DATABASE_URL);

  try {
    const passwordHash = await hashPassword(password.data);

    await prisma.$transaction(async (tx) => {
      const dispatcher = await tx.user.findUnique({ where: { email: email.data } });

      if (dispatcher && dispatcher.role !== Role.admin) {
        throw new Error("SEED_ADMIN_EMAIL уже используется клиентом. Выберите другой email.");
      }

      if (dispatcher) {
        await tx.user.update({ where: { id: dispatcher.id }, data: { passwordHash } });
      } else {
        await tx.user.create({ data: { name: "Диспетчер", email: email.data, passwordHash, role: Role.admin } });
      }

      for (const courier of couriers) {
        await tx.courier.upsert({
          where: { phone: courier.phone },
          update: { name: courier.name },
          create: courier,
        });
      }
    });

    console.log("Диспетчер и тестовые курьеры готовы.");
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
