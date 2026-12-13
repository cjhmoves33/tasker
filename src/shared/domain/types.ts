/** 'yyyy-MM-dd' 로컬 날짜 */
export type ISODate = string;
/** 'yyyy-MM-ddTHH:mm:ss' 로컬 시각 */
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
  /** 휴지통에 넣은 시각. 휴지통 밖이면 null */
  deletedAt: LocalDateTime | null;
};

/** 우선순위를 높은 것부터. 정렬 순서다 */
export const PRIORITIES = ["high", "medium", "low", "none"] as const;
export type Priority = (typeof PRIORITIES)[number];

type RecurrenceBase = {
  /** n일·n주·n개월·n년마다 */
  interval: number;
  /** 이 날보다 늦으면 다음 할 일을 만들지 않는다 */
  until: ISODate | null;
};

export type Recurrence = RecurrenceBase &
  (
    | { kind: "daily" }
    /** weekdays: 1=월 … 7=일 */
    | { kind: "weekly"; weekdays: number[] }
    /** monthDay: 처음 예정일의 날짜. 그 날짜가 없는 달은 말일 */
    | { kind: "monthly"; monthDay: number }
    /** month·monthDay: 처음 예정일의 월·일. 2/29처럼 그 날짜가 없는 해는 그달 말일 */
    | { kind: "yearly"; month: number; monthDay: number }
  );

export const RECURRENCE_KINDS: readonly Recurrence["kind"][] = ["daily", "weekly", "monthly", "yearly"];

/** 요일 이름. 매주 반복의 요일 번호 n은 WEEKDAY_NAMES[n - 1]이다 */
export const WEEKDAY_NAMES: readonly string[] = ["월", "화", "수", "목", "금", "토", "일"];

/**
 * 반복 규칙을 정할 때 넣는 값. 기준 날짜(매월의 날짜, 매년의 월·일)는 도메인이 예정일에서 정한다.
 * 매주의 요일을 빼면 예정일의 요일 하나다.
 * 매월의 날짜(monthDay, 1~31)를 주면 예정일 대신 그 날짜를 기준으로 삼는다.
 */
export type RecurrenceInput = RecurrenceBase &
  (
    | { kind: "daily" }
    | { kind: "weekly"; weekdays?: number[] }
    | { kind: "monthly"; monthDay?: number }
    | { kind: "yearly" }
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
  /** 휴지통에 넣은 시각. 휴지통 밖이면 null */
  deletedAt: LocalDateTime | null;
  /** 업무를 지울 때 함께 휴지통에 들어갔는지. 업무를 복원하면 이 할 일만 함께 돌아온다 */
  deletedWithProject: boolean;
};

export type Tag = { id: string; name: string };

/** 공휴일 목록에 더하거나 뺀 날. 쉬는 날 = 공휴일 + added − removed */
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

/** years는 목록이 있는 해다. 그 밖의 해는 공휴일 없이 주말만 빼고 "공휴일 정보 없음"으로 알린다. */
export type HolidayList = { years: number[]; holidays: Holiday[] };

/** 시계와 ID 생성기. 바깥에서 넣는다. */
export type Ctx = { today: ISODate; now: LocalDateTime; newId: () => string };

export type Remaining = {
  days: number;
  label: string;
  businessDays: number;
  state: "overdue" | "soon" | "normal";
  /** 마감이 남았는데 마감이 있는 해의 공휴일 목록이 없다. 그 해는 공휴일 없이 주말과 직접 더한 쉬는 날만 뺀다 */
  noHolidayInfo: boolean;
};

export type Progress = { done: number; total: number };
