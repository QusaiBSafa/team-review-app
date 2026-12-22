// Stands in for Jira Cloud during tests, so no real account is needed. Load it into the server:
// NODE_OPTIONS="--import ./tests/fake-jira.mjs" npm start
const SITE = "fake-team.atlassian.net";
const CLOUD_ID = "11111111-2222-4333-8444-555555555555";
const POINTS = "customfield_10016";
const DAY = 86_400_000;
const start = Date.now();
const ago = (days) => new Date(start - days * DAY);

const people = [
  { accountId: "acc-omar", accountType: "atlassian", displayName: "Omar Haddad" },
  { accountId: "acc-layan", accountType: "atlassian", displayName: "Layan Odeh" },
  { accountId: "acc-tester", accountType: "atlassian", displayName: "Tala Tester" },
  { accountId: "acc-bot", accountType: "app", displayName: "Automation" },
];

const sprints = [
  { id: 23, name: "Sprint 23", state: "closed", startDate: ago(22), endDate: ago(8), completeDate: ago(8) },
  { id: 24, name: "Sprint 24", state: "active", startDate: ago(8), endDate: new Date(start + 6 * DAY) },
];

const STATUS = { "To Do": "1", "In Progress": "2", "Code Review": "3", "Ready for QA": "4", Done: "5" };

let nextId = 100;
/** Steps are [days ago, status or @account]. */
function issue(key, sprint, type, title, points, steps, logs = []) {
  const id = String(nextId++);
  let status = "To Do";
  let assignee = null;
  const histories = steps.map(([days, to]) => {
    const created = Math.floor(ago(days).getTime() / 1000); // The bulk history gives seconds.
    if (to.startsWith("@")) {
      const item = { field: "assignee", fieldId: "assignee", from: assignee, fromString: null, to: to.slice(1), toString: to };
      assignee = to.slice(1);
      return { id: key, created, items: [item] };
    }
    const item = { field: "status", fieldId: "status", from: STATUS[status], fromString: status, to: STATUS[to], toString: to };
    status = to;
    return { id: key, created, items: [item] };
  });
  const worklogs = logs.map(([accountId, days, timeSpentSeconds]) => ({
    author: { accountId },
    started: ago(days).toISOString().replace("Z", "+0000"),
    timeSpentSeconds,
  }));
  return {
    sprint,
    histories,
    worklogs,
    id,
    key,
    fields: {
      summary: title,
      status: { id: STATUS[status], name: status },
      issuetype: { name: type },
      assignee: assignee && { accountId: assignee },
      created: ago(30).toISOString().replace("Z", "+0000"),
      [POINTS]: points,
    },
  };
}

const manyLogs = Array.from({ length: 25 }, () => ["acc-omar", 2, 1800]);
const issues = [
  issue("PAY-1", [24], "Story", "Retry failed card payments", 5, [
    [7, "@acc-omar"], [7, "In Progress"], [5.5, "Ready for QA"], [5.4, "@acc-tester"], [4, "Done"],
  ], [["acc-omar", 6, 5400]]),
  issue("PAY-2", [24], "Story", "Split a payment across two cards", 8, [[3.4, "@acc-omar"], [3.4, "In Progress"]], manyLogs),
  issue("PAY-3", [24], "Bug", "Ignore duplicate refund events", 3, [[2, "@acc-omar"], [2, "In Progress"], [1, "Ready for QA"]]),
  issue("PAY-4", [24], "Sub-task", "Write the migration", null, [[2, "@acc-omar"], [2, "In Progress"], [1, "Done"]]),
  issue("PAY-5", [23, 24], "Story", "اتجاه الصفحة من اليمين إلى اليسار", 5, [[10, "@acc-layan"], [10, "In Progress"]]),
  issue("PAY-6", [24], "Bug", "Arabic dates on invoices", null, [[3, "@acc-layan"], [3, "In Progress"], [2, "Done"]]),
  issue("PAY-7", [23], "Story", "Store card tokens safely", 5, [
    [15, "@acc-omar"], [15, "In Progress"], [14, "Ready for QA"], [13, "Done"],
  ]),
];

const json = (body, status = 200, headers) => Response.json(body, { status, headers });
let limited = false;

function answer(url, init) {
  let path = url.pathname;
  if (path === "/_edge/tenant_info") return json({ cloudId: CLOUD_ID });
  const gateway = url.hostname === "api.atlassian.com";
  if (gateway) {
    if (!path.startsWith(`/ex/jira/${CLOUD_ID}/`)) return json({}, 404);
    path = path.slice(`/ex/jira/${CLOUD_ID}`.length);
  }
  const [email, token] = atob(new Headers(init.headers).get("authorization")?.slice(6) ?? "").split(":");
  if (email !== "lead@example.com" || token !== (gateway ? "scoped-token" : "full-token")) {
    if (gateway || token !== "failing-token") return json({}, 401);
  }

  const body = init.body ? JSON.parse(init.body) : null;
  const slice = (all) => {
    const from = Number(url.searchParams.get("startAt"));
    const values = all.slice(from, from + 1); // One a page, to exercise paging.
    return json({ values, isLast: from + 1 >= all.length });
  };
  switch (path) {
    case "/rest/api/3/myself":
      return json(people[1]);
    case "/rest/agile/1.0/board":
      return slice([
        { id: 6, name: "Support", type: "kanban" },
        { id: 7, name: "Payments", type: "scrum" },
        { id: 8, name: "Website", type: "simple" },
      ]);
    case "/rest/agile/1.0/board/7/configuration":
      return json({
        location: { type: "project", key: "PAY" },
        columnConfig: {
          columns: [{ name: "Backlog", statuses: [] }, ...Object.entries(STATUS).map(([name, id]) => ({ name, statuses: [{ id }] }))],
        },
        estimation: { type: "field", field: { fieldId: POINTS, displayName: "Story Points" } },
      });
    case "/rest/api/3/project/PAY":
      return json({
        issueTypes: [
          { name: "Epic", subtask: false, hierarchyLevel: 1 },
          { name: "Sub-task", subtask: true, hierarchyLevel: -1 },
          { name: "Story", subtask: false, hierarchyLevel: 0 },
          { name: "Bug", subtask: false, hierarchyLevel: 0 },
          { name: "Task", subtask: false, hierarchyLevel: 0 },
        ],
      });
    case "/rest/api/3/user/assignable/search":
      return json(people);
    case "/rest/agile/1.0/board/7/sprint":
      return slice(sprints);
    case "/rest/api/3/search/jql": {
      if (token === "failing-token") return json({}, 500);
      if (!limited) {
        limited = true;
        return json({}, 429, { "Retry-After": "1" });
      }
      const sprint = Number(body.jql.match(/sprint = (\d+)/)[1]);
      const found = issues.filter((i) => i.sprint.includes(sprint));
      const from = Number(body.nextPageToken ?? 0);
      return json({
        issues: found.slice(from, from + 3).map(({ id, key, fields, worklogs }) => ({
          id,
          key,
          fields: { ...fields, worklog: { total: worklogs.length, worklogs: worklogs.slice(0, 20) } },
        })),
        ...(from + 3 < found.length ? { nextPageToken: String(from + 3) } : {}),
      });
    }
    case "/rest/api/3/changelog/bulkfetch":
      return json({
        issueChangeLogs: issues
          .filter((i) => body.issueIdsOrKeys.includes(i.id))
          .map((i) => ({ issueId: i.id, changeHistories: i.histories })),
      });
  }
  const logs = issues.find((i) => path === `/rest/api/3/issue/${i.id}/worklog`)?.worklogs;
  return logs ? json({ total: logs.length, worklogs: logs }) : json({}, 404);
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === SITE || url.hostname === "api.atlassian.com") return answer(url, init);
  if (url.hostname.endsWith(".atlassian.net")) return json({}, 404); // No such site.
  return realFetch(input, init);
};
