export type ISODate = string;
export type LocalDateTime = string;

export type Period = { start: ISODate | null; due: ISODate | null };

// 리스트·업무·할 일을 Area·Project·Task로 부른다. 저장 파일의 칸 이름이기도 해서, 바꾸려면 저장 형식의 버전을 올리고 옛 파일을 옮겨야 한다.
export type Area = Period & {
  id: string;
  name: string;
  memo: string;
  completedAt: LocalDateTime | null;
  createdAt: LocalDateTime;
  deletedAt: LocalDateTime | null;
};

export type Project = Period & {
  id: string;
  name: string;
  areaId: string | null;
  memo: string;
  completedAt: LocalDateTime | null;
  createdAt: LocalDateTime;
  deletedAt: LocalDateTime | null;
  deletedWithArea: boolean;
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

export type Task = Period & {
  id: string;
  title: string;
  // 하위 할 일은 두지 않는다. 진행률을 어느 단계에서 셀지 모호해지고, 하위 항목이 있는 것을 반복하면 그것까지 복제해야 한다(업무를 반복하지 않는 까닭도 같다).
  projectId: string | null;
  // 하루짜리에만 있다. 여러 날에 걸치면 어느 날의 시각인지 알 수 없다.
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

export type Data = { version: 3; areas: Area[]; projects: Project[]; tasks: Task[]; tags: Tag[]; daysOff: DaysOff };

export const emptyData = (): Data => ({
  version: 3,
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
