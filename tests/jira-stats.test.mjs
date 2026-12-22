// The counting rules, checked against small made-up ticket histories. Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { sprintStats, workingTime } from "../src/lib/jira/stats.ts";

const zone = "Asia/Hebron"; // UTC+2 in December.
const at = (text) => Date.parse(`${text}:00+02:00`);
const rules = {
  columns: [
    { name: "To Do", statusIds: ["1"], meaning: "todo" },
    { name: "In Progress", statusIds: ["2", "3"], meaning: "progress" },
    { name: "QA", statusIds: ["4"], meaning: "qa" },
    { name: "Done", statusIds: ["5"], meaning: "done" },
  ],
  countedTypes: ["Story", "Bug"],
  workDays: [0, 1, 2, 3, 4], // Friday and Saturday off.
  warnDays: 2,
  timeZone: zone,
};
// Sunday 13 December to Sunday 27 December 2026. Now is Tuesday 22 December, noon.
const sprint = { start: at("2026-12-13T09:00"), end: at("2026-12-27T09:00"), active: true };
const now = at("2026-12-22T12:00");

const STATUS = { todo: "1", progress: "2", review: "3", qa: "4", done: "5", blocked: "99" };

/** Builds a ticket from steps: [time, field, value]. */
function ticket(steps, extra = {}) {
  const state = { status: "1", assignee: null, points: "3" };
  const changes = steps.map(([time, field, value]) => {
    const to = field === "status" ? STATUS[value] : value;
    const change = { at: at(time), field, from: state[field], to };
    state[field] = to;
    return change;
  });
  return {
    key: "APP-1",
    title: "A ticket",
    type: "Story",
    statusId: state.status,
    statusName: "Some status",
    assigneeId: state.assignee,
    points: state.points === null ? null : Number(state.points),
    openedAt: at("2026-12-01T09:00"),
    changes,
    workLogs: [],
    ...extra,
  };
}

const stats = (tickets, overrides = {}, window = sprint) =>
  sprintStats([tickets].flat(), window, ["omar", "sara", "tester"], { ...rules, ...overrides }, now);
const totals = (result, id) => result.get(id).totals;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

const HOUR = 3_600_000;

test("working time skips days off", () => {
  // Thursday noon to Sunday noon: half of Thursday and half of Sunday.
  close(workingTime(at("2026-12-17T12:00"), at("2026-12-20T12:00"), rules) / HOUR, 24);
  close(workingTime(at("2026-12-18T08:00"), at("2026-12-19T20:00"), rules), 0);
  close(workingTime(at("2026-12-20T12:00"), at("2026-12-20T12:00"), rules), 0);
});

test("working time is right when the clocks change", () => {
  const berlin = { workDays: [0], timeZone: "Europe/Berlin" };
  const long = [Date.parse("2026-10-24T12:00:00Z"), Date.parse("2026-10-26T12:00:00Z")];
  const short = [Date.parse("2026-03-28T12:00:00Z"), Date.parse("2026-03-30T12:00:00Z")];
  close(workingTime(...long, berlin) / HOUR, 25);
  close(workingTime(...short, berlin) / HOUR, 23);
  // Clocks that jump forward at midnight.
  const cairo = { workDays: [5], timeZone: "Africa/Cairo" };
  close(workingTime(Date.parse("2026-04-23T12:00:00Z"), Date.parse("2026-04-25T12:00:00Z"), cairo) / HOUR, 23);
});

test("a finished ticket counts in QA and in Done, for the developer", () => {
  const result = stats(
    ticket([
      ["2026-12-14T09:00", "assignee", "omar"],
      ["2026-12-14T09:00", "status", "progress"],
      ["2026-12-15T09:00", "status", "qa"],
      ["2026-12-15T10:00", "assignee", "tester"],
      ["2026-12-16T09:00", "status", "done"],
    ]),
  );
  assert.deepEqual(totals(result, "omar"), { done: 1, donePoints: 3, qa: 1, qaPoints: 3, noPoints: 0 });
  assert.equal(totals(result, "tester").done, 0);
  assert.equal(result.get("tester").tickets.length, 0);
  const [row] = result.get("omar").tickets;
  close(row.days, 1);
  assert.equal(row.status, "Done");
  assert.equal(row.over, false);
});

test("handing the ticket to a tester just before moving it keeps the developer's credit", () => {
  const result = stats(
    ticket([
      ["2026-12-14T09:00", "assignee", "omar"],
      ["2026-12-14T09:00", "status", "progress"],
      ["2026-12-15T09:00", "assignee", "tester"],
      ["2026-12-15T09:02", "status", "qa"],
    ]),
  );
  assert.equal(totals(result, "omar").qa, 1);
  assert.equal(totals(result, "tester").qa, 0);
});

test("credit follows a real change of developer, and each sees their own time", () => {
  const result = stats(
    ticket([
      ["2026-12-14T09:00", "assignee", "omar"],
      ["2026-12-14T09:00", "status", "progress"],
      ["2026-12-15T09:00", "assignee", "sara"],
      ["2026-12-17T09:00", "status", "qa"],
    ]),
  );
  assert.equal(totals(result, "omar").qa, 0);
  assert.equal(totals(result, "sara").qa, 1);
  close(result.get("omar").tickets[0].days, 1);
  close(result.get("sara").tickets[0].days, 2);
});

test("a ticket QA sends back counts once, and its clock continues", () => {
  const result = stats(
    ticket([
      ["2026-12-13T10:00", "assignee", "omar"],
      ["2026-12-13T10:00", "status", "progress"],
      ["2026-12-14T10:00", "status", "qa"],
      ["2026-12-16T10:00", "status", "progress"],
      ["2026-12-17T10:00", "status", "qa"],
    ]),
  );
  assert.equal(totals(result, "omar").qa, 1);
  close(result.get("omar").tickets[0].days, 2);
});

test("skipping QA counts only as Done, and a reopened ticket stops counting", () => {
  const steps = [
    ["2026-12-14T09:00", "assignee", "omar"],
    ["2026-12-14T09:00", "status", "progress"],
    ["2026-12-15T09:00", "status", "done"],
  ];
  assert.deepEqual(totals(stats(ticket(steps)), "omar"), { done: 1, donePoints: 3, qa: 0, qaPoints: 0, noPoints: 0 });
  const reopened = stats(ticket([...steps, ["2026-12-16T09:00", "status", "progress"]]));
  assert.equal(totals(reopened, "omar").done, 0);
});

test("the warning uses total time, skips days off and leaves with the ticket", () => {
  const steps = [
    ["2026-12-10T09:00", "assignee", "omar"],
    ["2026-12-10T09:00", "status", "progress"],
  ];
  const open = stats(ticket(steps)).get("omar");
  assert.equal(open.warnings.length, 1);
  // 15 hours of Thursday, then Sunday to Thursday, Sunday, Monday and half of Tuesday.
  close(open.warnings[0].totalDays, 15 / 24 + 7.5);
  close(open.warnings[0].days, 15 / 24 + 6.5);
  assert.equal(open.warnings[0].since, at("2026-12-10T09:00"));

  const finished = stats(ticket([...steps, ["2026-12-21T09:00", "status", "qa"]])).get("omar");
  assert.equal(finished.warnings.length, 0);
  assert.equal(finished.tickets[0].over, true);

  // Sunday afternoon to Tuesday noon is just under two days.
  const weekend = ticket([
    ["2026-12-20T13:00", "assignee", "omar"],
    ["2026-12-20T13:00", "status", "progress"],
  ]);
  assert.equal(stats(weekend).get("omar").warnings.length, 0);
  assert.equal(stats(weekend, { warnDays: 1 }).get("omar").warnings.length, 1);
});

test("only the chosen ticket types count", () => {
  const steps = [
    ["2026-12-14T09:00", "assignee", "omar"],
    ["2026-12-14T09:00", "status", "progress"],
    ["2026-12-15T09:00", "status", "done"],
  ];
  const tickets = ["Story", "Bug", "Sub-task"].map((type) => ticket(steps, { type, key: type }));
  assert.equal(totals(stats(tickets), "omar").done, 2);
  assert.equal(totals(stats(tickets, { countedTypes: ["Sub-task"] }), "omar").done, 1);
});

test("a closed sprint keeps what was true when it ended", () => {
  const closed = { start: at("2026-12-01T09:00"), end: at("2026-12-13T09:00"), active: false };
  const late = ticket([
    ["2026-12-09T09:00", "assignee", "omar"],
    ["2026-12-09T09:00", "status", "progress"],
    ["2026-12-14T09:00", "points", "8"],
    ["2026-12-14T09:00", "status", "done"],
  ]);
  const before = stats(late, {}, closed).get("omar");
  assert.equal(before.totals.done, 0);
  assert.equal(before.tickets[0].status, "In Progress");
  assert.equal(before.tickets[0].points, 3);
  assert.equal(before.warnings.length, 0);
  assert.equal(totals(stats(late), "omar").donePoints, 8);
});

test("tickets without points are counted and reported", () => {
  const result = stats(
    ticket([
      ["2026-12-14T09:00", "points", null],
      ["2026-12-14T09:00", "assignee", "omar"],
      ["2026-12-14T09:00", "status", "progress"],
      ["2026-12-15T09:00", "status", "qa"],
    ]),
  );
  assert.deepEqual(totals(result, "omar"), { done: 0, donePoints: 0, qa: 1, qaPoints: 0, noPoints: 1 });
});

test("time in a status outside the board doesn't count", () => {
  const result = stats(
    ticket([
      ["2026-12-14T09:00", "assignee", "omar"],
      ["2026-12-14T09:00", "status", "progress"],
      ["2026-12-15T09:00", "status", "blocked"],
      ["2026-12-16T09:00", "status", "review"],
      ["2026-12-17T09:00", "status", "blocked"],
    ]),
  );
  const [row] = result.get("omar").tickets;
  close(row.days, 2);
  assert.equal(row.status, "Some status");
});

test("logged hours count for whoever logged them, inside the sprint only", () => {
  const workLogs = [
    { accountId: "omar", at: at("2026-12-14T12:00"), seconds: 3600 },
    { accountId: "omar", at: at("2026-12-02T12:00"), seconds: 7200 },
    { accountId: "sara", at: at("2026-12-15T12:00"), seconds: 1800 },
  ];
  const result = stats(ticket([], { workLogs }));
  assert.equal(result.get("omar").tickets[0].loggedSeconds, 3600);
  assert.equal(result.get("sara").tickets[0].loggedSeconds, 1800);
  assert.equal(result.get("tester").tickets.length, 0);
});
