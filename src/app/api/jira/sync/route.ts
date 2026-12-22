import { revalidatePath } from "next/cache";
import { syncJira } from "@/lib/jira/sync";
import { getUser } from "@/lib/session";

export const maxDuration = 60;

// A route rather than a server action: actions run one at a time, so a slow copy from Jira would
// hold up saving feedback.
export async function POST() {
  const user = await getUser();
  if (!user) return Response.json({ error: "Log in again." }, { status: 401 });
  const error = await syncJira(user.id);
  revalidatePath("/", "layout");
  return Response.json({ error });
}
