import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";

const allowedHosts = [
  "localhost:3000",
  "team-review-app*.vercel.app",
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  process.env.APP_HOST, // Set this when adding a custom domain.
].filter((host): host is string => Boolean(host));

export const auth = betterAuth({
  appName: "Team Review",
  baseURL: { allowedHosts, protocol: process.env.VERCEL ? "https" : "http" },
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  session: { expiresIn: 60 * 60 * 24 * 30 },
  // Kept in the database because serverless instances do not share memory.
  rateLimit: { enabled: process.env.NODE_ENV === "production", storage: "database" },
  plugins: [nextCookies()],
});
