import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// The key comes from the app's own secret, so there is nothing extra to set up. Changing
// BETTER_AUTH_SECRET makes stored tokens unreadable, and leads then enter a new one.
function key() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return Buffer.from(hkdfSync("sha256", secret, "", "jira-token", 32));
}

/** Tied to the lead, so a stored token can't be moved to someone else's account. */
export function encryptToken(token: string, leadId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(leadId));
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function decryptToken(stored: string, leadId: string): string | null {
  try {
    const data = Buffer.from(stored, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12))
      .setAAD(Buffer.from(leadId))
      .setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
