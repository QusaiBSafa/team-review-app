import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

export const getUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
});

/** Every page, query and action that touches team data goes through this. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
