import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

export function createPrisma(connectionString) {
  const url = new URL(connectionString);
  const schema = url.searchParams.get("schema") ?? "public";
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 3000 }, { schema }),
  });
}
