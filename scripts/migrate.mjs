// Applies the SQL files in ./drizzle. Runs before every build.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

const { DATABASE_URL, DATABASE_URL_UNPOOLED, VERCEL_ENV } = process.env;
const url = DATABASE_URL_UNPOOLED || DATABASE_URL;

if (VERCEL_ENV && VERCEL_ENV !== "production") {
  console.log("Skipping migrations: only production builds change the database.");
} else if (!url) {
  console.warn("Skipping migrations: DATABASE_URL is not set. The app needs it to run.");
} else {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
    console.log("Database is up to date.");
  } finally {
    await client.end();
  }
}
