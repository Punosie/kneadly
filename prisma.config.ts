import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx --conditions=react-server prisma/seed/index.ts",
  },
  datasource: {
    // Prisma CLI (migrate, studio) prefers DIRECT_URL: on Supabase the app's DATABASE_URL goes through the
    // transaction pooler, while migrations need a session connection. Locally only DATABASE_URL is set.
    url: process.env.DIRECT_URL || env("DATABASE_URL"),
  },
});
