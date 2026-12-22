// Walks through the whole app in a real browser. Needs the app running on
// http://localhost:3000 with an empty database: npm run build && npm start
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = "http://localhost:3000";
const run = Date.now();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : "chrome" });

const step = (name) => console.log(`✓ ${name}`);

async function newLead(name, viewport) {
  const context = await browser.newContext({ baseURL: BASE, viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("/register");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}-${run}@example.com`);
  await page.getByLabel("Password").fill("correct-horse-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
  return { page, problems, email: `${name.toLowerCase()}-${run}@example.com` };
}

const toast = (page, text) => page.getByRole("status").filter({ hasText: text }).waitFor();

async function addMember(page, name, role) {
  await page.getByRole("button", { name: "Add member" }).locator("visible=true").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Role").fill(role);
  await dialog.getByRole("button", { name: "Add team member" }).click();
  await toast(page, `${name} added`);
}

async function addFeedback(page, { member, type, body, date }) {
  await page.getByRole("button", { name: "Add feedback", exact: true }).locator("visible=true").first().click();
  const dialog = page.getByRole("dialog");
  if (member) await dialog.getByText(member, { exact: true }).click();
  await dialog.getByText(type, { exact: true }).click();
  await dialog.getByLabel("What happened?").fill(body);
  if (date) await dialog.getByLabel("When?").fill(date);
  await dialog.getByRole("button", { name: "Save feedback" }).click();
  await toast(page, "Feedback saved");
}

try {
  const signedOut = await (await browser.newContext({ baseURL: BASE })).newPage();
  for (const path of ["/dashboard", "/team", "/feedback"]) {
    await signedOut.goto(path);
    assert.equal(new URL(signedOut.url()).pathname, "/login");
  }
  step("signed-out visitors are sent to the login page");

  const { page, problems, email } = await newLead("Lina", { width: 1280, height: 850 });
  step("register");

  await addMember(page, "Omar Haddad", "Backend engineer");
  await page.goto("/team");
  await addMember(page, "سارة خليل", "مصممة");
  step("add team members, in English and Arabic");

  await addFeedback(page, { member: "Omar Haddad", type: "Positive", body: "Fixed the outage in 20 minutes" });
  await addFeedback(page, { member: "Omar Haddad", type: "Negative", body: "Missed the handover, 100% avoidable" });
  await addFeedback(page, { member: "سارة خليل", type: "Note", body: "تريد قيادة المشروع القادم" });
  step("add positive, negative and note");

  await page.getByRole("link", { name: "Omar Haddad" }).click();
  await page.getByRole("heading", { level: 1, name: "Omar Haddad" }).waitFor();
  const omarUrl = page.url();
  await page.getByText("Fixed the outage in 20 minutes").waitFor();
  await page.getByText("Missed the handover").waitFor();
  assert.equal(await page.getByText("تريد قيادة").count(), 0);
  await page.getByRole("navigation", { name: "Type" }).getByRole("link", { name: "Negative" }).click();
  await page.getByText("Fixed the outage").waitFor({ state: "detached" });
  await page.getByText("Missed the handover").waitFor();
  step("a member's page shows only their feedback and filters by type");

  await page.getByRole("button", { name: "Edit feedback" }).click();
  await page.getByRole("dialog").getByLabel("What happened?").fill("Handover was late, 100% avoidable");
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Handover was late").waitFor();
  step("edit feedback");

  await page.goto("/feedback");
  const results = page.getByRole("region", { name: "Results" });
  await results.getByText("3 entries").waitFor();
  await page.getByLabel("Search").fill("100%");
  await results.getByText("1 entry").waitFor();
  await page.getByRole("button", { name: "Clear" }).click();
  await results.getByText("3 entries").waitFor();
  await page.getByLabel("Team member").selectOption({ label: "سارة خليل" });
  await results.getByText("1 entry").waitFor();
  await page.getByRole("button", { name: "Clear" }).click();
  await results.getByText("3 entries").waitFor();
  await page.getByLabel("Type").selectOption("positive");
  await results.getByText("1 entry").waitFor();
  await page.getByLabel("To").fill("2020-01-01");
  await results.getByText("Nothing matches these filters.").waitFor();
  step("search and filter by person, type and date");

  await page.goto("/feedback?type=negative");
  await page.getByRole("button", { name: "Delete feedback" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await results.getByText("0 entries").waitFor();
  step("delete feedback after confirming");

  await page.goto(omarUrl);
  await page.getByRole("button", { name: "Archive" }).click();
  await page.getByRole("button", { name: "Restore" }).waitFor();
  await page.getByText("Fixed the outage").waitFor();
  await page.getByRole("button", { name: "Restore" }).click();
  await page.getByRole("button", { name: "Archive" }).waitFor();
  step("archive and restore a member, keeping their history");

  const other = await newLead("Rami", { width: 390, height: 844 });
  await addMember(other.page, "Huda", "");
  assert.equal((await other.page.goto(omarUrl)).status(), 404);
  await other.page.goto("/feedback");
  await other.page.getByText("0 entries").waitFor();

  // Forge a request that swaps in the other lead's member id.
  await other.page.goto("/team");
  const hudaId = (await other.page.getByRole("link", { name: "Huda" }).getAttribute("href")).split("/").pop();
  const omarId = new URL(omarUrl).pathname.split("/").pop();
  await other.page.route("**/*", (route) => {
    const body = route.request().postData();
    return route.continue(body?.includes(hudaId) ? { postData: body.replaceAll(hudaId, omarId) } : {});
  });
  await other.page.getByRole("button", { name: "Add feedback", exact: true }).locator("visible=true").click();
  await other.page.getByLabel("What happened?").fill("Forged");
  await other.page.getByRole("button", { name: "Save feedback" }).click();
  await other.page.getByRole("dialog").getByText("This no longer exists").waitFor();
  await page.goto("/feedback");
  await results.getByText("2 entries").waitFor();
  step("one lead can't see or write to another lead's team");

  await page.getByRole("button", { name: "Log out" }).locator("visible=true").click();
  await page.waitForURL("**/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByText("That email and password don't match.").waitFor();
  await page.getByLabel("Password").fill("correct-horse-1");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");
  step("log out, reject a wrong password, log in");

  assert.deepEqual([...problems, ...other.problems], []);
  step("no script errors");
} finally {
  await browser.close();
}
