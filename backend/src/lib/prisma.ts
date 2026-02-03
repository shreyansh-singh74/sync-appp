import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import path from "path";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// SQLite database path
const databasePath = path.resolve(__dirname, "../../prisma/dev.db");

// Create Prisma adapter with the database URL
const adapter = new PrismaBetterSqlite3({ url: `file:${databasePath}` });

// Create PrismaClient with the adapter
export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
