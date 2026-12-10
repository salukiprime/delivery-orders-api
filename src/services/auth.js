import argon2 from "argon2";
import { ApiError } from "../errors.js";
import { Prisma } from "../generated/prisma/client.ts";
import { Role } from "../generated/prisma/enums.ts";

const publicUser = { id: true, name: true, email: true, role: true };

export function hashPassword(password) {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function register(prisma, { name, email, password }) {
  const passwordHash = await hashPassword(password);

  try {
    return await prisma.user.create({
      data: { name, email, passwordHash, role: Role.user },
      select: publicUser,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ApiError(409, "EMAIL_TAKEN", "Пользователь с таким email уже существует.");
    }

    throw error;
  }
}

export async function login(prisma, { email, password }) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { ...publicUser, passwordHash: true },
  });

  if (!user || !(await argon2.verify(user.passwordHash, password))) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Проверьте email и пароль.");
  }

  const { id, name, role } = user;
  return { id, name, email: user.email, role };
}
