export const FEEDBACK_TYPES = ["positive", "negative", "note"] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];

export const TYPE_LABEL: Record<FeedbackType, string> = {
  positive: "Positive",
  negative: "Negative",
  note: "Note",
};

export type Counts = Record<FeedbackType, number>;

export type Member = {
  id: string;
  name: string;
  role: string;
  startDate: string | null;
  jiraAccountId: string | null;
  archived: boolean;
};

export type MemberSummary = Member & { counts: Counts; lastOn: string | null };

export type Entry = {
  id: string;
  memberId: string;
  memberName: string;
  type: FeedbackType;
  body: string;
  occurredOn: string;
};

export type Bucket = Counts & { start: string; label: string };

export const PERIODS = [
  { days: 7, label: "7 days", long: "the last 7 days" },
  { days: 30, label: "30 days", long: "the last 30 days" },
  { days: 90, label: "90 days", long: "the last 90 days" },
  { days: 365, label: "12 months", long: "the last 12 months" },
] as const;
export type Period = (typeof PERIODS)[number];
