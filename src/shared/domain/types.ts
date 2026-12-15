export type ISODate = string;
export type LocalDateTime = string;

export type Area = { id: string; name: string; createdAt: LocalDateTime };

export type Project = {
  id: string;
  name: string;
  areaId: string | null;
  start: ISODate | null;
  due: ISODate;
  memo: string;
  completedAt: LocalDateTime | null;
  createdAt: LocalDateTime;
  deletedAt: LocalDateTime | null;
};

export const PRIORITIES = ["high", "medium", "low", "none"] as const;
export type Priority = (typeof PRIORITIES)[number];

export type IsoWeekday = number;

type RecurrenceBase = {
  interval: number;
  until: ISODate | null;
};

export type Recurrence = RecurrenceBase &
  (
    | { kind: "daily" }
    | { kind: "weekly"; weekdays: IsoWeekday[] }
    | { kind: "monthly"; monthDay: number }
    | { kind: "yearly"; month: number; monthDay: number }
  );

export const RECURRENCE_KINDS: readonly Recurrence["kind"][] = ["daily", "weekly", "monthly", "yearly"];

export const WEEKDAY_NAMES: readonly string[] = ["월", "화", "수", "목", "금", "토", "일"];

export type RecurrenceInput = RecurrenceBase &
  (
    | { kind: "daily" }
    | { kind: "weekly"; weekdays?: IsoWeekday[] }
    | { kind: "monthly"; monthDay?: number }
    | { kind: "yearly"; month?: number; monthDay?: number }
  );

export type Task = {
  id: string;
  title: string;
  projectId: string | null;
  scheduled: ISODate | null;
  time: string | null;
  memo: string;
  completedAt: LocalDateTime | null;
  createdAt: LocalDateTime;
  priority: Priority;
  tagIds: string[];
  recurrence: Recurrence | null;
  deletedAt: LocalDateTime | null;
  deletedWithProject: boolean;
};

export type Tag = { id: string; name: string };

export type DaysOff = { added: ISODate[]; removed: ISODate[] };

export type Data = { version: 2; areas: Area[]; projects: Project[]; tasks: Task[]; tags: Tag[]; daysOff: DaysOff };

export const emptyData = (): Data => ({
  version: 2,
  areas: [],
  projects: [],
  tasks: [],
  tags: [],
  daysOff: { added: [], removed: [] },
});

type Holiday = { date: ISODate; name: string };

export type HolidayList = { coveredYears: number[]; holidays: Holiday[] };

export type Ctx = { today: ISODate; now: LocalDateTime; newId: () => string };

export type Remaining = {
  days: number;
  label: string;
  businessDays: number;
  state: "overdue" | "soon" | "normal";
  noHolidayInfo: boolean;
};

export type Progress = { done: number; total: number };
