// Walks through the Jira pages in a real browser, against the stand-in in fake-jira.mjs. Start the app with:
// npm run build && NODE_OPTIONS="--import ./tests/fake-jira.mjs" npm start
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = "http://localhost:3000";
const run = Date.now();
const SHOTS = process.env.SHOTS; // Optional folder for screenshots.
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  channel: process.env.CHROME_PATH ? undefined : "chrome",
});
const step = (name) => console.log(`✓ ${name}`);
const toast = (page, text) => page.getByRole("status").filter({ hasText: text }).waitFor();

async function newLead(name, viewport) {
  const context = await browser.newContext({ baseURL: BASE, viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("/register");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}-jira-${run}@example.com`);
  await page.getByLabel("Password").fill("correct-horse-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
  return { page, problems };
}

async function addMember(page, name) {
  await page.getByRole("button", { name: "Add member" }).locator("visible=true").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Add team member" }).click();
  await toast(page, `${name} added`);
}

async function connect(page, { site = "https://fake-team.atlassian.net/jira/projects", token }) {
  await page.getByLabel("Jira address").fill(site);
  await page.getByLabel("Your Jira email").fill("lead@example.com");
  await page.getByLabel("API token").fill(token);
  await page.getByRole("button", { name: /^(Connect|Save connection)$/ }).click();
}

/** The figures in the totals panel: done, done points, QA, QA points. */
const totals = (page) => page.locator("section[aria-labelledby=totals] dd").allTextContents();
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

try {
  const signedOut = await (await browser.newContext({ baseURL: BASE })).newPage();
  await signedOut.goto("/jira");
  assert.equal(new URL(signedOut.url()).pathname, "/login");
  assert.equal((await signedOut.request.post("/api/jira/sync")).status(), 401);
  step("signed-out visitors can't open the Jira page or start an update");

  const { page, problems } = await newLead("Lina", { width: 1360, height: 900 });
  await addMember(page, "Omar Haddad");
  await page.goto("/team");
  await addMember(page, "ليان عودة");
  await addMember(page, "Dana Saleh");
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Connect Jira" }).click();
  await page.waitForURL("**/jira");

  for (const site of ["https://example.com", "fake-team.atlassian.net.example.com", "http://127.0.0.1:5432"]) {
    await connect(page, { site, token: "full-token" });
    await page.getByRole("alert").filter({ hasText: "Enter a Jira Cloud address" }).waitFor();
    await page.reload();
  }
  await connect(page, { site: "nobody-here.atlassian.net", token: "full-token" });
  await page.getByRole("alert").filter({ hasText: "There is no Jira at this address" }).waitFor();
  await connect(page, { token: "wrong" });
  await page.getByRole("alert").filter({ hasText: "didn't accept this email and token" }).waitFor();
  step("wrong addresses and tokens are refused, with a reason");

  const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Token expires on").fill(soon);
  await connect(page, { token: "scoped-token" });
  await toast(page, "Jira connected");
  await page.getByText("fake-team.atlassian.net", { exact: true }).waitFor();
  await page.getByText("Create a new one in Atlassian").waitFor();
  assert.ok(!(await page.content()).includes("scoped-token"));
  step("connect with a read-only token, which the page never shows again");

  assert.deepEqual(await page.getByRole("combobox", { name: "Board" }).locator("option").allTextContents(), ["Choose a board", "Payments", "Website"]);
  await page.getByRole("combobox", { name: "Board" }).selectOption({ label: "Payments" });
  await page.getByRole("button", { name: "Use this board" }).click();
  await page.getByLabel("Ready for QA").waitFor();
  const meaning = (name) => page.getByRole("combobox", { name, exact: true }).inputValue();
  assert.deepEqual(
    await Promise.all(["To Do", "In Progress", "Code Review", "Ready for QA", "Done"].map(meaning)),
    ["todo", "progress", "progress", "qa", "done"],
  );
  assert.equal(await page.getByRole("combobox", { name: "Omar Haddad" }).inputValue(), "acc-omar");
  assert.equal(await page.getByRole("combobox", { name: "ليان عودة" }).inputValue(), "");
  assert.equal(await page.getByRole("combobox", { name: "Omar Haddad" }).getByRole("option", { name: "Automation" }).count(), 0);
  for (const [type, on] of [["Story", true], ["Bug", true], ["Task", false], ["Sub-task", false]]) {
    assert.equal(await page.getByLabel(type, { exact: true }).isChecked(), on);
  }
  assert.equal(await page.getByLabel("Epic").count(), 0);
  step("choosing a board fills in columns, people and ticket types");

  await page.getByRole("combobox", { name: "ليان عودة" }).selectOption("acc-omar");
  await page.getByRole("button", { name: "Save and open the dashboard" }).click();
  await page.getByRole("alert").filter({ hasText: "same Jira account" }).waitFor();
  await page.getByRole("combobox", { name: "ليان عودة" }).selectOption("acc-layan");
  await page.getByLabel("Fri", { exact: true }).check();
  await page.getByLabel("Sat", { exact: true }).check();
  await shot(page, "jira-settings");
  await page.getByRole("button", { name: "Save and open the dashboard" }).click();
  await page.waitForURL("**/dashboard");
  await page.getByRole("heading", { name: "Whole team, Sprint 24 so far" }).waitFor();
  assert.deepEqual(await totals(page), ["2", "5", "2", "8"]);
  await page.getByText("1 of these tickets has no story points").waitFor();
  await page.getByRole("heading", { name: "2 tickets in progress for more than 2 days" }).waitFor();
  await page.getByText("carried over from an earlier sprint").waitFor();
  await page.getByRole("row", { name: /Dana Saleh/ }).getByText("No Jira account chosen").waitFor();
  await page.getByRole("heading", { name: "Latest feedback" }).waitFor();
  await page.getByText("Updated just now").waitFor();
  await shot(page, "dashboard-team");
  step("the first save copies the sprints and shows the team's numbers");

  const tabs = page.getByRole("navigation", { name: "Dashboards" });
  await tabs.getByRole("link", { name: /Omar Haddad/ }).click();
  await page.getByRole("heading", { level: 2, name: "Omar Haddad" }).waitFor();
  assert.deepEqual(await totals(page), ["1", "5", "2", "8"]);
  const late = page.getByRole("row", { name: /PAY-2 / });
  await late.getByText("3.4 days").waitFor();
  await late.getByText("12h 30m").waitFor(); // 25 logs, more than Jira sends at first.
  await page.getByRole("row", { name: /PAY-1 / }).getByText("1.5 days").waitFor();
  assert.equal(await page.getByText("PAY-4").count(), 0);
  assert.equal(
    await page.getByRole("link", { name: /PAY-3/ }).first().getAttribute("href"),
    "https://fake-team.atlassian.net/browse/PAY-3",
  );
  await shot(page, "dashboard-person");
  await tabs.getByRole("link", { name: /ليان عودة/ }).click();
  await page.getByRole("row", { name: /PAY-5/ }).getByText("8.0 days").waitFor();
  await page.getByRole("row", { name: /PAY-5/ }).getByText("10.0 days in total").waitFor();
  await tabs.getByRole("link", { name: "Dana Saleh" }).click();
  await page.getByText("isn't matched to a Jira account").waitFor();
  step("each person has a tab with their own tickets, time and logged hours");

  await tabs.getByRole("link", { name: /Omar Haddad/ }).click();
  await page.getByRole("heading", { level: 2, name: "Omar Haddad" }).waitFor();
  await page.getByRole("combobox", { name: "Sprint" }).selectOption("23");
  await page.getByRole("heading", { name: "Sprint 23", exact: true }).waitFor();
  assert.deepEqual(await totals(page), ["1", "5", "1", "5"]);
  assert.equal(await page.getByRole("heading", { name: /in progress for more than/ }).count(), 0);
  await tabs.getByRole("link", { name: "Team" }).click();
  await page.getByRole("heading", { name: "Whole team, Sprint 23" }).waitFor();
  step("an earlier sprint stays chosen across tabs");

  await page.goto("/jira");
  await page.getByLabel("Sub-task", { exact: true }).check();
  await page.getByLabel("Warn after").fill("4");
  await page.getByRole("button", { name: "Save changes" }).click();
  await toast(page, "Jira settings saved");
  await page.goto("/dashboard");
  await page.getByRole("heading", { name: "1 ticket in progress for more than 4 days" }).waitFor();
  assert.deepEqual(await totals(page), ["3", "5", "2", "8"]);
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.getByText("Updated just now").waitFor();
  assert.deepEqual(await totals(page), ["3", "5", "2", "8"]);
  step("changing the ticket types and the limit changes the numbers at once");

  const other = await newLead("Rami", { width: 390, height: 844 });
  await addMember(other.page, "Omar Haddad");
  await other.page.goto("/dashboard?sprint=24");
  await other.page.getByRole("link", { name: "Connect Jira" }).waitFor();
  assert.equal(await other.page.getByText("Sprint 24").count(), 0);
  await other.page.goto("/jira");
  await connect(other.page, { token: "failing-token" });
  await toast(other.page, "Jira connected");
  await other.page.getByRole("combobox", { name: "Board" }).selectOption({ label: "Payments" });
  await other.page.getByRole("button", { name: "Use this board" }).click();
  await other.page.getByRole("button", { name: "Save and open the dashboard" }).click();
  await other.page.waitForURL("**/dashboard");
  await other.page.getByRole("alert").filter({ hasText: "Jira couldn't answer" }).waitFor();
  await other.page.getByRole("heading", { name: "Latest feedback" }).waitFor();
  step("another lead sees none of it, and a failing Jira leaves the feedback working");

  await other.page.goto("/jira");
  await other.page.getByRole("button", { name: "Change", exact: true }).click();
  await connect(other.page, { token: "full-token" });
  await toast(other.page, "Jira connected");
  await other.page.goto("/dashboard");
  await other.page.getByRole("heading", { name: "Whole team, Sprint 24 so far" }).waitFor();
  await shot(other.page, "phone-team");
  await other.page.getByRole("navigation", { name: "Dashboards" }).getByRole("link", { name: /Omar/ }).click();
  await other.page.getByRole("heading", { name: "Tickets worked on this sprint" }).waitFor();
  const overflow = await other.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `the page is ${overflow}px too wide`);
  await shot(other.page, "phone-person");
  await other.page.goto("/jira");
  await shot(other.page, "phone-settings");
  step("a new token repairs the connection, and everything fits a phone");

  await page.goto("/jira");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("button", { name: "Disconnect Jira" }).click();
  await toast(page, "Jira disconnected");
  await page.getByRole("button", { name: "Connect", exact: true }).waitFor();
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Connect Jira" }).waitFor();
  assert.equal(await page.getByText("Sprint 24").count(), 0);
  step("disconnecting removes the Jira data and brings the old dashboard back");

  assert.deepEqual([...problems, ...other.problems], []);
  step("no script errors");
} finally {
  await browser.close();
}
