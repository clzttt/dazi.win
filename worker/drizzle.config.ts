import { defineConfig } from "drizzle-kit";

// `pnpm --filter @dazi/worker db:generate` writes the SQL migrations that
// wrangler applies (wrangler.jsonc: d1_databases[].migrations_dir)
export default defineConfig({
  dialect: "sqlite",
  schema: "./db/schema.ts",
  out: "./migrations",
});
