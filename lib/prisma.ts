import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { isPetal } from "./studio-server";

function client(schema?: string) {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL }, { schema });
  return new PrismaClient({ adapter });
}

const cache = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
  petalDb?: PrismaClient;
};

// Authentication always uses the original client.
export const prisma = cache.prisma ?? client();
const petalDb = cache.petalDb ?? client("petalstories");

if (process.env.NODE_ENV !== "production") {
  cache.prisma = prisma;
  cache.petalDb = petalDb;
}

export function studioDb() {
  return isPetal() ? petalDb : prisma;
}
