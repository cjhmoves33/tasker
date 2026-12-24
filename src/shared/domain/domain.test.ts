import { describe, expect, it } from "vitest";
import {
  type Command,
  type Ctx,
  type Data,
  DomainError,
  type HolidayList,
  type Priority,
  type RecurrenceInput,
  type Row,
  type Scope,
  type Task,
  addISOMonths,
  apply,
  calendar,
  dataCounts,
  dateParts,
  dataProblem,
  daysBetween,
  daysOffYear,
  detail,
  emptyData,
  homeScopeOf,
  isISODate,
  isTime,
  isWeekend,
  menuBar,
  movedPeriod,
  nextTaskOf,
  outsideOf,
  parseQuickAdd,
  periodProblem,
  purgeExpiredTrash,
  quickAddCommand,
  record,
  redo,
  resolveScope,
  scopeView,
  search,
  sidebar,
  startHistory,
  timeline,
  toCompactLocalDateTime,
  toISODate,
  toTime,
  undo,
  weekdayOf,
} from "./index";

const TODAY = "2026-12-09";

const NO_HOLIDAYS: HolidayList = { coveredYears: [2026, 2027], holidays: [] };

const day = (date: string | null) => ({ start: date, due: date });

const weeklyOnMonday: RecurrenceInput = { kind: "weekly", interval: 1, weekdays: [1], until: null };

function ctx(today = TODAY): Ctx {
  let n = 0;
  return { today, now: `${today}T10:00:00`, newId: () => `id${++n}` };
}

const at = (c: Ctx, now: string): Ctx => ({ ...c, today: now.slice(0, 10), now });

function run(commands: Command[], c: Ctx = ctx(), start: Data = emptyData()): Data {
  return commands.reduce((data, cmd) => apply(data, cmd, c), start);
}

const recorded = (commands: Command[], c: Ctx = ctx(), start: Data = emptyData()) =>
  commands.reduce((h, cmd) => record(h, cmd, c), startHistory(start));

function errorCodeOf(act: () => unknown): string | null {
  try {
    act();
    return null;
  } catch (e) {
    return e instanceof DomainError ? e.code : `not-domain-error: ${String(e)}`;
  }
}

function taskId(data: Data, title: string): string {
  const task = data.tasks.find((t) => t.title === title);
  if (!task) throw new Error(`할 일이 없다: ${title}`);
  return task.id;
}

function projectId(data: Data, name: string): string {
  const project = data.projects.find((p) => p.name === name);
  if (!project) throw new Error(`업무가 없다: ${name}`);
  return project.id;
}

function outline(data: Data, scope: Scope, label: (r: Row) => string = (r) => r.title) {
  return scopeView(data, scope, TODAY, NO_HOLIDAYS).groups.map((g) => [g.kind, g.rows.map(label)] as const);
}

function repeating(data: Data, scope: Scope, today = TODAY) {
  return scopeView(data, scope, today, NO_HOLIDAYS).groups.map((g) => [
    g.kind,
    g.rows.map((r) =>
      r.kind === "task"
        ? [r.title, r.start ?? "날짜 없음", r.recurring ? "반복" : ""].filter(Boolean).join(" ")
        : r.title,
    ),
  ]);
}

describe("사이드바", () => {
  it("업무는 소속 리스트 아래에 남은 기간과 함께 보인다", () => {
    const data = run([
      { type: "area.create", name: "회사" },
      { type: "project.create", name: "신년 워크숍 준비", areaId: "id1", start: "2026-12-01", due: "2026-12-18" },
    ]);

    const nav = sidebar(data, TODAY, NO_HOLIDAYS);

    expect(nav.areas).toHaveLength(1);
    expect(nav.areas[0].name).toBe("회사");
    expect(nav.areas[0].projects[0]).toMatchObject({
      name: "신년 워크숍 준비",
      remaining: { days: 9, label: "D-9", businessDays: 7, state: "normal" },
    });
  });

  it("리스트 없는 업무는 미분류에 마감 순으로 보이고, 남은 기간의 경계를 지킨다", () => {
    const data = run([
      { type: "project.create", name: "일요일 마감", areaId: null, start: null, due: "2026-12-13" },
      { type: "project.create", name: "토요일 마감", areaId: null, start: null, due: "2026-12-12" },
      { type: "project.create", name: "오늘 마감", areaId: null, start: null, due: "2026-12-09" },
      { type: "project.create", name: "지난 마감", areaId: null, start: null, due: "2026-12-07" },
    ]);

    const rows = sidebar(data, TODAY, NO_HOLIDAYS).unclassified.map((p) => [p.name, p.remaining]);

    expect(rows).toEqual([
      ["지난 마감", { days: -2, label: "D+2", businessDays: 0, state: "overdue", noHolidayInfo: false }],
      ["오늘 마감", { days: 0, label: "D-Day", businessDays: 0, state: "soon", noHolidayInfo: false }],
      ["토요일 마감", { days: 3, label: "D-3", businessDays: 2, state: "soon", noHolidayInfo: false }],
      ["일요일 마감", { days: 4, label: "D-4", businessDays: 2, state: "normal", noHolidayInfo: false }],
    ]);
  });
});

describe("잘못된 명령", () => {
  const codeOf = (commands: Command[]) => errorCodeOf(() => run(commands));

  it("시작일이 마감보다 늦은 업무는 만들 수 없다", () => {
    expect(
      codeOf([{ type: "project.create", name: "업무", areaId: null, start: "2026-12-20", due: "2026-12-10" }]),
    ).toBe("start-after-due");
  });

  it("이름이 비어 있으면 리스트도 업무도 만들 수 없다", () => {
    expect(codeOf([{ type: "area.create", name: "  " }])).toBe("name-required");
    expect(codeOf([{ type: "project.create", name: "", areaId: null, start: null, due: "2026-12-10" }])).toBe(
      "name-required",
    );
  });

  it("제목이 비어 있으면 할 일을 만들 수도 고칠 수도 없다", () => {
    const create: Command = { type: "task.create", title: "행사", projectId: null, ...day(null), time: null };
    expect(codeOf([{ ...create, title: "  " }])).toBe("title-required");
    expect(codeOf([create, { type: "task.update", id: "id1", patch: { title: " " } }])).toBe("title-required");
  });

  it("없는 리스트에 업무를 만들 수 없다", () => {
    expect(codeOf([{ type: "project.create", name: "업무", areaId: "nope", start: null, due: "2026-12-10" }])).toBe(
      "not-found",
    );
  });
});

describe("오늘 범위", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "신년 워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
    { type: "task.create", title: "일정 조율", projectId: "id2", ...day("2026-12-09"), time: null },
    { type: "task.create", title: "리뷰 회의", projectId: null, ...day("2026-12-09"), time: "16:00" },
    { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" },
    { type: "task.create", title: "명단 확인", projectId: "id2", ...day("2026-12-07"), time: null },
    { type: "task.create", title: "내일 할 일", projectId: null, ...day("2026-12-10"), time: null },
    { type: "task.create", title: "날짜 없는 일", projectId: null, ...day(null), time: null },
    { type: "task.create", title: "끝낸 일", projectId: null, ...day("2026-12-09"), time: null },
  ]);
  const data = apply(base, { type: "task.toggle", id: taskId(base, "끝낸 일") }, ctx());

  it("밀린 할 일, 오늘 할 일(시각 없는 것 먼저), 오늘 끝낸 일 순으로 묶인다", () => {
    expect(outline(data, { kind: "today" })).toEqual([
      ["slipped", ["명단 확인"]],
      ["ongoing", ["일정 조율", "팀 모임", "리뷰 회의"]],
      ["done", ["끝낸 일"]],
    ]);
  });

  it("할 일 줄에 소속 업무 이름과 남은 기간이 붙는다", () => {
    const row = scopeView(data, { kind: "today" }, TODAY, NO_HOLIDAYS).groups[1].rows[0];
    expect(row).toMatchObject({
      kind: "task",
      title: "일정 조율",
      project: { name: "신년 워크숍 준비", remaining: { label: "D-9" } },
    });
    const inboxRow = scopeView(data, { kind: "today" }, TODAY, NO_HOLIDAYS).groups[1].rows[1];
    expect(inboxRow).toMatchObject({ title: "팀 모임", time: "09:30", project: null });
  });

  it("밀린 할 일은 끝내면 밀린 할 일 그룹에서 빠진다", () => {
    const done = apply(data, { type: "task.toggle", id: taskId(data, "명단 확인") }, ctx());
    expect(outline(done, { kind: "today" })[0]).toEqual(["ongoing", ["일정 조율", "팀 모임", "리뷰 회의"]]);
  });
});

describe("다음 7일 범위", () => {
  it("밀린 할 일 다음에 오늘부터 7일째까지의 할 일을 날짜별로 묶는다", () => {
    const data = run([
      { type: "task.create", title: "8일째", projectId: null, ...day("2026-12-16"), time: null },
      { type: "task.create", title: "7일째", projectId: null, ...day("2026-12-15"), time: null },
      { type: "task.create", title: "모레", projectId: null, ...day("2026-12-11"), time: null },
      { type: "task.create", title: "오늘", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "어제 못 한 일", projectId: null, ...day("2026-12-08"), time: null },
    ]);

    const view = scopeView(data, { kind: "next7" }, TODAY, NO_HOLIDAYS);

    expect(view.groups.map((g) => [g.kind, g.date ?? null, g.rows.map((r) => r.title)])).toEqual([
      ["slipped", null, ["어제 못 한 일"]],
      ["date", "2026-12-09", ["오늘"]],
      ["date", "2026-12-11", ["모레"]],
      ["date", "2026-12-15", ["7일째"]],
    ]);
  });
});

describe("마감 임박 범위", () => {
  it("업무를 마감 초과, D-3 이내, 그 뒤로 나누고 각각 마감 순으로 둔다", () => {
    const data = run([
      { type: "area.create", name: "동호회" },
      { type: "project.create", name: "다음 달", areaId: "id1", start: null, due: "2027-01-05" },
      { type: "project.create", name: "이틀 남음", areaId: null, start: null, due: "2026-12-11" },
      { type: "project.create", name: "지난주 마감", areaId: "id1", start: null, due: "2026-12-04" },
      { type: "project.create", name: "오늘 마감", areaId: null, start: null, due: "2026-12-09" },
      { type: "project.create", name: "다음 주", areaId: null, start: null, due: "2026-12-16" },
    ]);

    expect(outline(data, { kind: "deadlines" })).toEqual([
      ["overdue", ["지난주 마감"]],
      ["soon", ["오늘 마감", "이틀 남음"]],
      ["later", ["다음 주", "다음 달"]],
    ]);
  });

  it("업무 줄에는 리스트, 남은 기간, 진행률이 붙는다", () => {
    const data = run([
      { type: "area.create", name: "동호회" },
      { type: "project.create", name: "설문 결과 정리", areaId: "id1", start: null, due: "2026-12-11" },
      { type: "task.create", title: "명단 확인", projectId: "id2", ...day(null), time: null },
      { type: "task.create", title: "응답 모으기", projectId: "id2", ...day(null), time: null },
      { type: "task.toggle", id: "id3" },
    ]);

    expect(scopeView(data, { kind: "deadlines" }, TODAY, NO_HOLIDAYS).groups[0].rows[0]).toMatchObject({
      kind: "project",
      title: "설문 결과 정리",
      area: { name: "동호회" },
      remaining: { label: "D-2", businessDays: 2 },
      progress: { done: 1, total: 2 },
    });
  });
});

describe("업무 완료", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "교육 일정 조율", areaId: "id1", start: null, due: "2026-12-08" },
    { type: "task.create", title: "자료 점검", projectId: "id2", ...day("2026-12-07"), time: null },
    { type: "task.create", title: "순서 수정", projectId: "id2", ...day(null), time: null },
    { type: "task.create", title: "어제 끝낸 일", projectId: null, ...day(null), time: null },
  ]);
  const yesterday = apply(base, { type: "task.toggle", id: taskId(base, "어제 끝낸 일") }, ctx("2026-12-08"));
  const completed = apply(yesterday, { type: "project.complete", id: projectId(base, "교육 일정 조율") }, ctx());

  it("업무를 완료하면 남은 할 일도 함께 완료된다", () => {
    expect(scopeView(completed, { kind: "project", projectId: "id2" }, TODAY, NO_HOLIDAYS).groups).toMatchObject([
      {
        kind: "done",
        rows: [
          { title: "자료 점검", done: true },
          { title: "순서 수정", done: true },
        ],
      },
    ]);
  });

  it("완료된 업무는 사이드바와 마감 임박에서 빠진다", () => {
    expect(sidebar(completed, TODAY, NO_HOLIDAYS).areas[0].projects).toEqual([]);
    expect(outline(completed, { kind: "deadlines" })).toEqual([]);
  });

  it("완료 목록은 완료한 날짜별로 최근 것부터 묶는다", () => {
    expect(outline(completed, { kind: "completed" }).map(([kind, titles]) => [kind, [...titles].sort()])).toEqual([
      ["completedOn", ["순서 수정", "교육 일정 조율", "자료 점검"].sort()],
      ["completedOn", ["어제 끝낸 일"]],
    ]);
    expect(scopeView(completed, { kind: "completed" }, TODAY, NO_HOLIDAYS).groups.map((g) => g.date)).toEqual([
      "2026-12-09",
      "2026-12-08",
    ]);
  });

  it("업무를 되돌려도 할 일은 완료 상태로 남는다", () => {
    const reopened = apply(completed, { type: "project.reopen", id: "id2" }, ctx());
    expect(sidebar(reopened, TODAY, NO_HOLIDAYS).areas[0].projects.map((p) => p.name)).toEqual(["교육 일정 조율"]);
    expect(outline(reopened, { kind: "project", projectId: "id2" })).toEqual([["done", ["자료 점검", "순서 수정"]]]);
  });
});

describe("기본함 · 업무 · 리스트 · 미분류 범위", () => {
  const data = (() => {
    const d = run([
      { type: "area.create", name: "회사" },
      { type: "project.create", name: "나중 업무", areaId: "id1", start: null, due: "2026-12-30" },
      { type: "project.create", name: "급한 업무", areaId: "id1", start: null, due: "2026-12-10" },
      { type: "project.create", name: "미분류 업무", areaId: null, start: null, due: "2026-12-20" },
      { type: "task.create", title: "날짜 없는 잡일", projectId: null, ...day(null), time: null },
      { type: "task.create", title: "내일 잡일", projectId: null, ...day("2026-12-10"), time: null },
      { type: "task.create", title: "끝낸 잡일", projectId: null, ...day(null), time: null },
      { type: "task.create", title: "업무 안 할 일 B", projectId: "id3", ...day("2026-12-12"), time: null },
      { type: "task.create", title: "업무 안 할 일 A", projectId: "id3", ...day("2026-12-10"), time: null },
    ]);
    return apply(d, { type: "task.toggle", id: taskId(d, "끝낸 잡일") }, ctx());
  })();

  it("기본함은 업무에 속하지 않은 할 일을 시작하는 날 순(날짜 없는 것은 뒤)으로 보여준다", () => {
    expect(outline(data, { kind: "inbox" })).toEqual([
      ["open", ["내일 잡일", "날짜 없는 잡일"]],
      ["done", ["끝낸 잡일"]],
    ]);
  });

  it("업무 범위는 그 업무의 할 일을 시작하는 날 순으로 보여준다", () => {
    expect(outline(data, { kind: "project", projectId: "id3" })).toEqual([
      ["open", ["업무 안 할 일 A", "업무 안 할 일 B"]],
    ]);
  });

  it("리스트 범위와 미분류 범위는 업무를 마감 순으로 보여준다", () => {
    expect(outline(data, { kind: "area", areaId: "id1" })).toEqual([["open", ["급한 업무", "나중 업무"]]]);
    expect(outline(data, { kind: "unclassified" })).toEqual([["open", ["미분류 업무"]]]);
  });
});

describe("고치기와 지우기", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
    { type: "task.create", title: "숙소 예약", projectId: "id2", ...day("2026-12-10"), time: "14:00" },
    { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
  ]);

  it("리스트 이름을 바꿀 수 있다", () => {
    const data = apply(base, { type: "area.update", id: "id1", patch: { name: "회사 1팀" } }, ctx());
    expect(sidebar(data, TODAY, NO_HOLIDAYS).areas[0].name).toBe("회사 1팀");
  });

  it("업무의 마감을 고치면 남은 기간이 바뀌고, 규칙에 어긋난 수정은 거부된다", () => {
    const data = apply(
      base,
      { type: "project.update", id: "id2", patch: { due: "2026-12-11", name: " 워크숍 준비 1차 " } },
      ctx(),
    );
    expect(sidebar(data, TODAY, NO_HOLIDAYS).areas[0].projects[0]).toMatchObject({
      name: "워크숍 준비 1차",
      remaining: { label: "D-2" },
    });
    expect(() => apply(base, { type: "project.update", id: "id2", patch: { start: "2026-12-20" } }, ctx())).toThrow(
      new DomainError("start-after-due"),
    );
    expect(() => apply(base, { type: "project.update", id: "id2", patch: { areaId: "nope" } }, ctx())).toThrow(
      new DomainError("not-found"),
    );
  });

  it("할 일의 날짜를 지우면 시각도 지워진다", () => {
    const id = taskId(base, "숙소 예약");
    const data = apply(base, { type: "task.update", id, patch: { ...day(null) } }, ctx());
    expect(data.tasks.find((t) => t.id === id)).toMatchObject({ ...day(null), time: null });
  });

  it("소속 업무의 마감을 넘기면 넘긴 날 수를 준다", () => {
    const id = taskId(base, "숙소 예약");
    const data = apply(base, { type: "task.update", id, patch: { ...day("2026-12-19") } }, ctx());
    expect(scopeView(data, { kind: "project", projectId: "id2" }, TODAY, NO_HOLIDAYS).groups[0].rows[0]).toMatchObject({
      outside: { before: 0, after: 1 },
    });
    expect(scopeView(base, { kind: "project", projectId: "id2" }, TODAY, NO_HOLIDAYS).groups[0].rows[0]).toMatchObject({
      outside: { before: 0, after: 0 },
    });
  });

  it("할 일을 다른 업무나 기본함으로 옮길 수 있다", () => {
    const id = taskId(base, "잡일");
    const moved = apply(base, { type: "task.update", id, patch: { projectId: "id2" } }, ctx());
    expect(outline(moved, { kind: "project", projectId: "id2" })).toEqual([["open", ["숙소 예약", "잡일"]]]);
    expect(outline(moved, { kind: "inbox" })).toEqual([]);
  });
});

describe("빠른 추가", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
  ]);
  const add = (scope: Scope, due?: string) => apply(base, { type: "quickAdd", scope, title: "새 일", due }, ctx());
  const added = (data: Data) => {
    const task = data.tasks.find((t) => t.title === "새 일");
    const project = data.projects.find((p) => p.name === "새 일");
    return task
      ? { made: "task", projectId: task.projectId, start: task.start, due: task.due }
      : { made: "project", areaId: project?.areaId, due: project?.due };
  };

  it("오늘·다음 7일에서는 오늘 하루짜리 기본함 할 일을 만든다", () => {
    expect(added(add({ kind: "today" }))).toEqual({ made: "task", projectId: null, ...day(TODAY) });
    expect(added(add({ kind: "next7" }))).toEqual({ made: "task", projectId: null, ...day(TODAY) });
  });

  it("기본함에서는 날짜 없는 할 일, 업무에서는 그 업무의 할 일을 만든다", () => {
    expect(added(add({ kind: "inbox" }))).toEqual({ made: "task", projectId: null, ...day(null) });
    expect(added(add({ kind: "project", projectId: "id2" }))).toEqual({
      made: "task",
      projectId: "id2",
      ...day(null),
    });
  });

  it("리스트에서는 그 리스트의 업무를, 마감 임박·미분류에서는 미분류 업무를 만든다", () => {
    expect(added(add({ kind: "area", areaId: "id1" }, "2026-12-20"))).toEqual({
      made: "project",
      areaId: "id1",
      due: "2026-12-20",
    });
    expect(added(add({ kind: "deadlines" }, "2026-12-20"))).toEqual({
      made: "project",
      areaId: null,
      due: "2026-12-20",
    });
    expect(added(add({ kind: "unclassified" }, "2026-12-20"))).toEqual({
      made: "project",
      areaId: null,
      due: "2026-12-20",
    });
  });

  it("업무를 만드는 범위에서 마감이 없으면 마감 없는 업무를 만들고, 완료 목록에서는 만들 수 없다", () => {
    expect(added(add({ kind: "area", areaId: "id1" }))).toEqual({ made: "project", areaId: "id1", due: null });
    expect(() => add({ kind: "completed" })).toThrow(new DomainError("not-allowed"));
  });

  it("범위 보기는 입력창이 무엇을 만드는지 알려준다", () => {
    const spec = (scope: Scope) => scopeView(base, scope, TODAY, NO_HOLIDAYS).quickAdd;
    expect(spec({ kind: "today" })).toEqual({ creates: "task" });
    expect(spec({ kind: "area", areaId: "id1" })).toEqual({ creates: "project" });
    expect(spec({ kind: "completed" })).toBeNull();
  });
});

describe("빠른 추가 문장으로 만들기", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
  ]);
  const inbox: Scope = { kind: "inbox" };

  const fromSentence = (text: string, scope: Scope, today = TODAY, pickedDue?: string) =>
    quickAddCommand(scope, text, parseQuickAdd(text, scope, today, []), pickedDue);

  function madeTask(data: Data, title: string, today = TODAY) {
    const d = detail(data, { kind: "task", id: taskId(data, title) }, today, NO_HOLIDAYS);
    if (d?.kind !== "task") throw new Error("할 일이 없다");
    const { start, due, time, recurrence, projectId } = d.task;
    return { start, due, time, recurrence, projectId };
  }

  it("할 일을 만드는 범위에서는 문장의 날짜·시각으로 할 일을 만든다", () => {
    const data = apply(base, fromSentence("모레 오후 3시 리뷰", { kind: "today" }), ctx());
    expect(madeTask(data, "리뷰")).toEqual({
      ...day("2026-12-11"),
      time: "15:00",
      recurrence: null,
      projectId: null,
    });
  });

  it("반복이 있으면 같은 명령에서 반복 규칙까지 정한다. 실행 취소 한 번에 통째로 사라지고, 다시 실행하면 반복까지 돌아온다", () => {
    const added = record(startHistory(base), fromSentence("매주 월요일 주간 보고", inbox), ctx());
    expect(madeTask(added.data, "주간 보고")).toEqual({
      ...day("2026-12-14"),
      time: null,
      recurrence: weeklyOnMonday,
      projectId: null,
    });

    const undone = undo(added);
    expect(outline(undone.data, inbox)).toEqual([]);
    expect(undo(undone)).toBe(undone);

    expect(madeTask(redo(undone).data, "주간 보고").recurrence).toEqual(weeklyOnMonday);
  });

  describe("매월 반복은 문장에 쓴 날짜를 기준 날짜로 쓴다", () => {
    function nextAfterCompleting(data: Data, title: string, c: Ctx): string | null {
      const id = taskId(data, title);
      const { start } = madeTask(data, title, c.today);
      if (start === null) throw new Error(`시작일이 없다: ${title}`);
      const on = { ...c, today: start, now: `${start}T10:00:00` };
      const after = apply(data, { type: "task.toggle", id }, on);
      const next = nextTaskOf(data, after, id);
      const d = next ? detail(after, { kind: "task", id: next }, on.today, NO_HOLIDAYS) : null;
      return d?.kind === "task" ? d.task.start : null;
    }

    it('11월에 "매월 31일"이면 첫 시작일은 11/30이고, 다음은 12/31이다', () => {
      const c = ctx("2026-11-10");
      const data = apply(base, fromSentence("매월 31일 보고", inbox, c.today), c);
      expect(madeTask(data, "보고", c.today)).toMatchObject({
        ...day("2026-11-30"),
        recurrence: { kind: "monthly", interval: 1, until: null, monthDay: 31 },
      });
      expect(nextAfterCompleting(data, "보고", c)).toBe("2026-12-31");
    });

    it('"12/14 매월 25일"이면 첫 시작일은 12/14이고, 다음은 12/25다', () => {
      const c = ctx();
      const data = apply(base, fromSentence("12/14 매월 25일 보고", inbox), c);
      expect(madeTask(data, "보고")).toMatchObject({
        ...day("2026-12-14"),
        recurrence: { kind: "monthly", interval: 1, until: null, monthDay: 25 },
      });
      expect(nextAfterCompleting(data, "보고", c)).toBe("2026-12-25");
    });

    it("반복 규칙 정하기도 매월의 날짜를 받고, 1~31의 정수가 아니면 거부한다", () => {
      const made = run([{ type: "task.create", title: "보고", projectId: null, ...day("2026-12-14"), time: null }]);
      const recur = (monthDay: number) =>
        apply(
          made,
          { type: "task.recur", id: "id1", recurrence: { kind: "monthly", interval: 1, until: null, monthDay } },
          ctx(),
        );
      expect(madeTask(recur(31), "보고").recurrence).toEqual({
        kind: "monthly",
        interval: 1,
        until: null,
        monthDay: 31,
      });
      for (const monthDay of [0, 32, 1.5]) expect(() => recur(monthDay)).toThrow(new DomainError("invalid-recurrence"));
    });
  });

  it("반복 할 일에는 시작일이 있어야 한다는 규칙을 그대로 검사한다. 거부한 명령은 할 일도 만들지 않는다", () => {
    const h = startHistory(base);
    const daily = { kind: "daily", interval: 1, until: null } as const;
    expect(() =>
      record(h, { type: "quickAdd", scope: inbox, title: "운동", ...day(null), recurrence: daily }, ctx()),
    ).toThrow(new DomainError("recurrence-needs-date"));
    expect(outline(h.data, inbox)).toEqual([]);
  });

  describe("#태그를 적으면", () => {
    const withTags = run([
      { type: "tag.create", name: "회의" },
      { type: "tag.create", name: "대기 중" },
    ]);
    const add = (text: string, scope: Scope) =>
      quickAddCommand(scope, text, parseQuickAdd(text, scope, TODAY, withTags.tags), undefined);
    const tagNames = (data: Data, title: string) => {
      const d = detail(data, { kind: "task", id: taskId(data, title) }, TODAY, NO_HOLIDAYS);
      return d?.kind === "task" ? d.row.tags.map((t) => t.name) : null;
    };

    it("할 일에 붙고, 실행 취소 한 번에 할 일이 사라진다. 태그는 그대로 남는다", () => {
      const added = record(startHistory(withTags), add("내일 견적서 #회의", inbox), ctx());
      expect(tagNames(added.data, "견적서")).toEqual(["회의"]);
      expect(undo(added).data).toEqual(withTags);
    });

    it("반복 할 일에도 붙는다", () => {
      expect(tagNames(apply(withTags, add("매주 월요일 보고 #회의", inbox), ctx()), "보고")).toEqual(["회의"]);
    });

    it("없는 태그는 새로 만들지 않고 제목에 남긴다", () => {
      const data = apply(withTags, add("견적서 #없는태그", inbox), ctx());
      expect(tagNames(data, "견적서 #없는태그")).toEqual([]);
      expect(data.tags).toEqual(withTags.tags);
    });

    it("태그 범위에서는 그 범위의 태그와 함께 붙고, 같은 태그를 적어도 한 번만 붙는다", () => {
      const scope: Scope = { kind: "tag", tagId: withTags.tags[0].id };
      const data = apply(withTags, add("견적서 #대기 중 #회의", scope), ctx());
      expect(tagNames(data, "견적서")).toEqual(["회의", "대기 중"]);
    });

    it("그사이 지운 태그면 거부하고 할 일도 만들지 않는다", () => {
      const deleted = apply(withTags, { type: "tag.delete", id: withTags.tags[0].id }, ctx());
      expect(errorCodeOf(() => apply(deleted, add("견적서 #회의", inbox), ctx()))).toBe("not-found");
    });
  });

  it("받은 날짜가 없으면 범위의 기본값을 쓴다", () => {
    expect(
      madeTask(
        apply(base, { type: "quickAdd", scope: { kind: "today" }, title: "리뷰", time: "15:00" }, ctx()),
        "리뷰",
      ),
    ).toMatchObject({
      ...day(TODAY),
      time: "15:00",
    });
    expect(
      madeTask(apply(base, { type: "quickAdd", scope: inbox, title: "리뷰", ...day(null) }, ctx()), "리뷰"),
    ).toMatchObject({ ...day(null) });
  });

  it("받은 값이 하나도 없으면 v2와 똑같이 만든다", () => {
    const scopes: Scope[] = [{ kind: "today" }, { kind: "next7" }, inbox, { kind: "project", projectId: "id2" }];
    for (const scope of scopes) {
      const v2 = apply(base, { type: "quickAdd", scope, title: "새 일" }, ctx());
      expect(
        apply(base, { type: "quickAdd", scope, title: "새 일", ...day(null), time: null, recurrence: null }, ctx()),
      ).toEqual(v2);
      expect(apply(base, fromSentence("새 일", scope), ctx())).toEqual(v2);
    }
    const area: Scope = { kind: "area", areaId: "id1" };
    expect(apply(base, fromSentence("새 업무", area, TODAY, "2026-12-20"), ctx())).toEqual(
      apply(base, { type: "quickAdd", scope: area, title: "새 업무", due: "2026-12-20" }, ctx()),
    );
  });

  describe("업무를 만드는 범위", () => {
    const area: Scope = { kind: "area", areaId: "id1" };
    const madeProject = (data: Data, name: string) => {
      const d = detail(data, { kind: "project", id: projectId(data, name) }, TODAY, NO_HOLIDAYS);
      return d?.kind === "project" ? { due: d.project.due, areaId: d.project.areaId, start: d.project.start } : null;
    };

    it("문장에서 알아들은 마감으로 업무를 만든다. 마감 칸을 고르지 않아도 된다", () => {
      expect(madeProject(apply(base, fromSentence("금요일까지 기획서", area), ctx()), "기획서")).toEqual({
        due: "2026-12-11",
        areaId: "id1",
        start: null,
      });
    });

    it("문장에 마감이 없으면 고른 마감을 쓰고, 고른 마감도 없으면 마감 없이 만든다", () => {
      expect(
        madeProject(apply(base, fromSentence("기획서", area, TODAY, "2026-12-20"), ctx()), "기획서"),
      ).toMatchObject({ due: "2026-12-20" });
      expect(madeProject(apply(base, fromSentence("기획서", area), ctx()), "기획서")).toMatchObject({ due: null });
    });
  });

  it("업무·태그 범위에서도 소속 업무와 태그는 그대로 두고 문장의 값을 더한다", () => {
    const c = ctx();
    const tagged = apply(base, { type: "task.create", title: "준비", projectId: null, ...day(null), time: null }, c);
    const withTag = apply(tagged, { type: "task.tag", id: taskId(tagged, "준비"), name: "보고" }, c);
    const tag: Scope = { kind: "tag", tagId: withTag.tags[0].id };

    const inProject = apply(withTag, fromSentence("내일 10:30 숙소 점검", { kind: "project", projectId: "id2" }), c);
    expect(madeTask(inProject, "숙소 점검")).toEqual({
      ...day("2026-12-10"),
      time: "10:30",
      recurrence: null,
      projectId: "id2",
    });

    const inTag = apply(withTag, fromSentence("매일 팀 모임", tag), c);
    expect(madeTask(inTag, "팀 모임").recurrence).toEqual({ kind: "daily", interval: 1, until: null });
    expect(outline(inTag, tag)).toEqual([["open", ["팀 모임", "준비"]]]);
  });
});

describe("범위별 개수와 업무 진행률", () => {
  it("사이드바는 범위별 개수를, 미분류 범위의 업무 줄은 진행률을 보여준다", () => {
    const d = run([
      { type: "project.create", name: "급한 업무", areaId: null, start: null, due: "2026-12-10" },
      { type: "project.create", name: "여유 업무", areaId: null, start: null, due: "2026-12-30" },
      { type: "task.create", title: "밀린 일", projectId: "id1", ...day("2026-12-08"), time: null },
      { type: "task.create", title: "오늘 일", projectId: "id1", ...day("2026-12-09"), time: null },
      { type: "task.create", title: "사흘 뒤 일", projectId: null, ...day("2026-12-12"), time: null },
      { type: "task.create", title: "기본함 일", projectId: null, ...day(null), time: null },
    ]);
    const data = apply(d, { type: "task.toggle", id: taskId(d, "오늘 일") }, ctx());

    const nav = sidebar(data, TODAY, NO_HOLIDAYS);

    expect(nav.counts).toEqual({ today: 1, next7: 2, deadlines: 1, inbox: 2 });
    expect(scopeView(data, { kind: "unclassified" }, TODAY, NO_HOLIDAYS).groups[0].rows[0]).toMatchObject({
      title: "급한 업무",
      progress: { done: 1, total: 2 },
    });
  });
});

describe("캘린더", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "워크숍 준비", areaId: "id1", start: "2026-12-01", due: "2026-12-18" },
    { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-11" },
    { type: "project.create", name: "끝난 업무", areaId: null, start: null, due: "2026-12-05" },
    { type: "task.create", title: "숙소 예약", projectId: "id2", ...day("2026-12-10"), time: "14:00" },
    { type: "task.create", title: "회의", projectId: null, ...day("2026-12-09"), time: null },
    { type: "task.create", title: "날짜 없는 일", projectId: null, ...day(null), time: null },
  ]);
  const data = apply(base, { type: "project.complete", id: "id4" }, ctx());

  it("완료되지 않은 업무는 시작일(없으면 마감)부터 마감까지, 할 일은 그 날짜에 놓인다", () => {
    const cal = calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS);
    expect(cal.projects.map((p) => [p.name, p.start, p.due, p.filterKey])).toEqual([
      ["워크숍 준비", "2026-12-01", "2026-12-18", "id1"],
      ["설문 조사", "2026-12-11", "2026-12-11", "unclassified"],
    ]);
    expect(cal.tasks.map((t) => [t.title, t.first, t.time, t.filterKey])).toEqual([
      ["회의", "2026-12-09", null, "inbox"],
      ["숙소 예약", "2026-12-10", "14:00", "id1"],
    ]);
  });

  it("끌 수 있는지(movable)를 이동 명령과 같은 판정으로 준다: 완료한 할 일은 끌 수 없다", () => {
    const done = apply(data, { type: "task.toggle", id: taskId(data, "회의") }, ctx());
    const cal = calendar(done, { hidden: [] }, TODAY, NO_HOLIDAYS);
    expect(cal.projects.map((p) => [p.name, p.movable])).toEqual([
      ["워크숍 준비", true],
      ["설문 조사", true],
    ]);
    expect(cal.tasks.map((t) => [t.title, t.movable])).toEqual([
      ["회의", false],
      ["숙소 예약", true],
    ]);
  });

  it("리스트·미분류·기본함 단위로 숨길 수 있다", () => {
    const cal = calendar(data, { hidden: ["id1", "inbox"] }, TODAY, NO_HOLIDAYS);
    expect(cal.projects.map((p) => p.name)).toEqual(["설문 조사"]);
    expect(cal.tasks).toEqual([]);
  });

  it("주·일 뷰: 할 일은 날짜 순, 같은 날 안에서는 시각 없는 것(종일 줄, 우선순위 순) 먼저, 시각 있는 것(시간 칸) 시각 순이다", () => {
    const week = run([
      { type: "task.create", title: "목요일 마무리", projectId: null, ...day("2026-12-10"), time: "17:00" },
      { type: "task.create", title: "리뷰 회의", projectId: null, ...day("2026-12-09"), time: "16:00" },
      { type: "task.create", title: "메일 답장", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" },
      { type: "task.create", title: "행사 확인", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "월요일 정리", projectId: null, ...day("2026-12-07"), time: null },
    ]);
    const high = apply(
      week,
      { type: "task.update", id: taskId(week, "행사 확인"), patch: { priority: "high" } },
      ctx(),
    );
    const data = apply(high, { type: "task.toggle", id: taskId(week, "월요일 정리") }, ctx());

    const cal = calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS);

    expect(cal.tasks.map((t) => [t.title, t.first, t.time, t.done])).toEqual([
      ["월요일 정리", "2026-12-07", null, true],
      ["행사 확인", "2026-12-09", null, false],
      ["메일 답장", "2026-12-09", null, false],
      ["팀 모임", "2026-12-09", "09:30", false],
      ["리뷰 회의", "2026-12-09", "16:00", false],
      ["목요일 마무리", "2026-12-10", "17:00", false],
    ]);
  });
});

describe("캘린더에서 끌어서 일정 바꾸기", () => {
  const base = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "워크숍 준비", areaId: "id1", start: "2026-12-01", due: "2026-12-18" },
    { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-11" },
  ]);
  const bars = (data: Data) =>
    calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS).projects.map((p) => [p.name, p.start, p.due]);

  it("업무 막대를 끌면 시작일과 마감이 같은 날수만큼 옮겨 간다", () => {
    const moved = apply(
      base,
      { type: "period.move", kind: "project", id: projectId(base, "워크숍 준비"), days: 3 },
      ctx(),
    );

    expect(bars(moved)).toEqual([
      ["워크숍 준비", "2026-12-04", "2026-12-21"],
      ["설문 조사", "2026-12-11", "2026-12-11"],
    ]);
  });

  it("시작일이 없는 업무를 끌면 마감만 옮기고, 시작일은 계속 없다", () => {
    const id = projectId(base, "설문 조사");
    const moved = apply(base, { type: "period.move", kind: "project", id, days: -3 }, ctx());

    expect(bars(moved)).toEqual([
      ["워크숍 준비", "2026-12-01", "2026-12-18"],
      ["설문 조사", "2026-12-08", "2026-12-08"],
    ]);
    expect(detail(moved, { kind: "project", id }, TODAY, NO_HOLIDAYS)?.row).toMatchObject({
      start: null,
      due: "2026-12-08",
    });
  });

  it("할 일을 끌면 날짜가 바뀌고, 시각은 놓은 자리를 따른다", () => {
    const data = run([
      { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" },
      { type: "task.create", title: "메일 답장", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "리뷰 회의", projectId: null, ...day("2026-12-09"), time: "16:00" },
    ]);
    const moved = run(
      [
        { type: "task.move", id: taskId(data, "팀 모임"), date: "2026-12-11", time: "09:30" },
        { type: "task.move", id: taskId(data, "메일 답장"), date: "2026-12-10", time: "13:30" },
        { type: "task.move", id: taskId(data, "리뷰 회의"), date: "2026-12-10", time: null },
      ],
      ctx(),
      data,
    );

    expect(calendar(moved, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => [t.title, t.first, t.time])).toEqual([
      ["리뷰 회의", "2026-12-10", null],
      ["메일 답장", "2026-12-10", "13:30"],
      ["팀 모임", "2026-12-11", "09:30"],
    ]);
  });

  it("주·일 뷰의 시간 칸에 놓으면 놓은 시각이 든 30분 칸의 시작으로 맞추고, 월 뷰에서는 시각을 그대로 둔다", () => {
    const data = run([
      { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:15" },
      { type: "task.create", title: "점심 약속", projectId: null, ...day("2026-12-09"), time: "09:40" },
      { type: "task.create", title: "메일 답장", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "같은 칸", projectId: null, ...day("2026-12-09"), time: "09:15" },
      { type: "task.create", title: "월 뷰", projectId: null, ...day("2026-12-09"), time: "09:15" },
    ]);
    const moved = run(
      [
        {
          type: "task.move",
          id: taskId(data, "팀 모임"),
          date: "2026-12-09",
          time: "09:45",
          snapToSlotStart: true,
        },
        {
          type: "task.move",
          id: taskId(data, "점심 약속"),
          date: "2026-12-10",
          time: "10:10",
          snapToSlotStart: true,
        },
        {
          type: "task.move",
          id: taskId(data, "메일 답장"),
          date: "2026-12-10",
          time: "13:30",
          snapToSlotStart: true,
        },
        {
          type: "task.move",
          id: taskId(data, "같은 칸"),
          date: "2026-12-11",
          time: "09:15",
          snapToSlotStart: true,
        },
        { type: "task.move", id: taskId(data, "월 뷰"), date: "2026-12-11", time: "09:15" },
      ],
      ctx(),
      data,
    );

    expect(calendar(moved, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => [t.title, t.first, t.time])).toEqual([
      ["팀 모임", "2026-12-09", "09:30"],
      ["점심 약속", "2026-12-10", "10:00"],
      ["메일 답장", "2026-12-10", "13:30"],
      ["같은 칸", "2026-12-11", "09:00"],
      ["월 뷰", "2026-12-11", "09:15"],
    ]);
  });

  it("캘린더가 준 놓은 자리(Date)를 toISODate·toTime으로 바꿔 보내면 그 날짜와 시각이 된다", () => {
    const data = run([{ type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" }]);
    const droppedAt = (dropped: Date) =>
      calendar(
        apply(data, { type: "task.move", id: "id1", date: toISODate(dropped), time: toTime(dropped) }, ctx()),
        { hidden: [] },
        TODAY,
        NO_HOLIDAYS,
      ).tasks.map((t) => [t.first, t.time]);

    expect(droppedAt(new Date(2026, 11, 10, 9, 5))).toEqual([["2026-12-10", "09:05"]]);
    expect(droppedAt(new Date(2026, 11, 11, 0, 0))).toEqual([["2026-12-11", "00:00"]]);
    expect(droppedAt(new Date(2026, 11, 11, 23, 59, 59))).toEqual([["2026-12-11", "23:59"]]);
  });

  it("시간 칸에 맞춘 끌기도 실행 취소 한 단계다", () => {
    const data = run([{ type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:15" }]);
    const times = (d: Data) => calendar(d, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => t.time);

    const moved = record(
      startHistory(data),
      { type: "task.move", id: "id1", date: "2026-12-09", time: "09:45", snapToSlotStart: true },
      ctx(),
    );

    expect(times(moved.data)).toEqual(["09:30"]);
    expect(times(undo(moved).data)).toEqual(["09:15"]);
    expect(times(redo(undo(moved)).data)).toEqual(["09:30"]);
  });

  it("완료한 할 일과 업무는 끌어 옮길 수 없다", () => {
    const data = run([
      { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-11" },
      { type: "task.create", title: "회의 자료 출력", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.toggle", id: "id2" },
      { type: "project.complete", id: "id1" },
    ]);

    expect(() => apply(data, { type: "task.move", id: "id2", date: "2026-12-10", time: null }, ctx())).toThrow(
      new DomainError("not-movable"),
    );
    expect(() => apply(data, { type: "period.move", kind: "project", id: "id1", days: 3 }, ctx())).toThrow(
      new DomainError("not-movable"),
    );
  });

  it("업무 막대의 끝을 늘이거나 줄이면 마감만 바뀐다", () => {
    const id = projectId(base, "워크숍 준비");
    const longer = apply(base, { type: "project.update", id, patch: { due: "2026-12-22" } }, ctx());
    const shorter = apply(base, { type: "project.update", id, patch: { due: "2026-12-15" } }, ctx());

    expect(bars(longer)[0]).toEqual(["워크숍 준비", "2026-12-01", "2026-12-22"]);
    expect(bars(shorter)[0]).toEqual(["워크숍 준비", "2026-12-01", "2026-12-15"]);
  });

  it("할 일을 업무 마감보다 늦은 날에 놓아도 막지 않고 경고를 붙인다", () => {
    const data = run([
      { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-11" },
      { type: "task.create", title: "설문 점검", projectId: "id1", ...day("2026-12-10"), time: null },
    ]);

    const moved = apply(data, { type: "task.move", id: "id2", date: "2026-12-14", time: null }, ctx());

    expect(
      calendar(moved, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => [t.title, t.first, t.outside.after]),
    ).toEqual([["설문 점검", "2026-12-14", 3]]);
  });

  it("반복 할 일을 끌어 옮기면 옮긴 날부터 간격을 세고, 요일은 규칙대로다", () => {
    const weekly = run([
      { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
      { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
      { type: "task.move", id: "id1", date: "2026-12-16", time: null },
      { type: "task.toggle", id: "id1" },
    ]);
    expect(calendar(weekly, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => [t.first, t.done])).toEqual([
      ["2026-12-16", true],
      ["2026-12-21", false],
    ]);

    const data = run([
      { type: "task.create", title: "격주 회의", projectId: null, ...day("2026-12-14"), time: "10:00" },
      { type: "task.recur", id: "id1", recurrence: { kind: "weekly", interval: 2, weekdays: [1], until: null } },
      { type: "task.move", id: "id1", date: "2026-12-21", time: "10:00" },
      { type: "task.toggle", id: "id1" },
    ]);

    expect(calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => [t.first, t.time, t.done])).toEqual([
      ["2026-12-21", "10:00", true],
      ["2027-01-04", "10:00", false],
    ]);
  });

  it("끌기 한 번은 실행 취소 한 단계다", () => {
    const id = projectId(base, "워크숍 준비");
    const moved = record(startHistory(base), { type: "period.move", kind: "project", id, days: 7 }, ctx());

    expect(bars(moved.data)[0]).toEqual(["워크숍 준비", "2026-12-08", "2026-12-25"]);
    expect(bars(undo(moved).data)[0]).toEqual(["워크숍 준비", "2026-12-01", "2026-12-18"]);
    expect(bars(redo(undo(moved)).data)[0]).toEqual(["워크숍 준비", "2026-12-08", "2026-12-25"]);
  });
});

describe("캘린더의 앞으로의 반복 일정", () => {
  function upcoming(data: Data, first: string, last: string, hidden: string[] = []) {
    return calendar(data, { hidden, range: { first, last } }, TODAY, NO_HOLIDAYS).upcoming.map((u) => [
      u.title,
      u.first,
      u.time,
    ]);
  }

  it("보이는 기간 안에서 열린 반복 할 일의 다음 날짜들을 계산한다. 열린 할 일 자신의 날짜는 할 일로 놓인다", () => {
    const data = run([
      { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: "09:30" },
      { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
    ]);

    expect(upcoming(data, "2026-11-30", "2027-01-03")).toEqual([
      ["주간 보고", "2026-12-21", "09:30"],
      ["주간 보고", "2026-12-28", "09:30"],
    ]);
    expect(
      calendar(data, { hidden: [], range: { first: "2026-11-30", last: "2027-01-03" } }, TODAY, NO_HOLIDAYS).tasks.map(
        (t) => [t.title, t.first],
      ),
    ).toEqual([["주간 보고", "2026-12-14"]]);
  });

  it("밀린 반복 할 일의 앞으로의 일정은 오늘 다음부터다(오늘 완료하면 생길 날짜부터). 지난 날짜는 그리지 않는다", () => {
    const data = run([
      { type: "task.create", title: "메일 정리", projectId: null, ...day("2026-12-07"), time: null },
      { type: "task.recur", id: "id1", recurrence: { kind: "daily", interval: 1, until: null } },
    ]);

    expect(upcoming(data, "2026-12-07", "2026-12-13").map(([, date]) => date)).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("n주마다 여러 요일도 완료할 때와 같은 날짜다: 2주마다 월·수, 밀린 12/7 할 일 → 12/21 · 12/23 · 1/4 · 1/6", () => {
    const data = run([
      { type: "task.create", title: "격주 회의", projectId: null, ...day("2026-12-07"), time: "14:00" },
      { type: "task.recur", id: "id1", recurrence: { kind: "weekly", interval: 2, weekdays: [1, 3], until: null } },
    ]);

    expect(upcoming(data, "2026-12-14", "2027-01-10").map(([, date]) => date)).toEqual([
      "2026-12-21",
      "2026-12-23",
      "2027-01-04",
      "2027-01-06",
    ]);
  });

  it("끝나는 날을 넘지 않는다", () => {
    const data = run([
      { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
      {
        type: "task.recur",
        id: "id1",
        recurrence: { kind: "weekly", interval: 1, weekdays: [1], until: "2026-12-21" },
      },
    ]);

    expect(upcoming(data, "2026-11-30", "2027-01-03").map(([, date]) => date)).toEqual(["2026-12-21"]);
  });

  it("손으로 고친 파일에서 온 형식이 맞지 않는 규칙(요일 0)은 다음 날짜가 없는 곳에서 끝난다", () => {
    const data = run([
      { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-07"), time: null },
      { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
    ]);
    const corrupt: Data = {
      ...data,
      tasks: [{ ...data.tasks[0], recurrence: { kind: "weekly", interval: 1, until: null, weekdays: [0] } }],
    };

    expect(upcoming(corrupt, "2026-11-30", "2027-01-10").map(([, date]) => date)).toEqual(["2026-12-13"]);
  });

  it("매월 31일 반복은 그 날짜가 없는 달에는 말일에 놓이고, 다음 달에는 다시 31일이다", () => {
    const data = run([
      { type: "task.create", title: "월말 보고", projectId: null, ...day("2026-12-31"), time: null },
      { type: "task.recur", id: "id1", recurrence: { kind: "monthly", interval: 1, until: null } },
    ]);

    expect(upcoming(data, "2026-12-28", "2027-01-31").map(([, date]) => date)).toEqual(["2027-01-31"]);
    expect(upcoming(data, "2027-02-01", "2027-02-28").map(([, date]) => date)).toEqual(["2027-02-28"]);
    expect(upcoming(data, "2027-03-01", "2027-04-04").map(([, date]) => date)).toEqual(["2027-03-31"]);
  });

  describe("그리는 반복 할 일", () => {
    const base = run([
      { type: "area.create", name: "회사" },
      { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-31" },
      { type: "task.create", title: "행사 점검", projectId: "id2", ...day("2026-12-16"), time: null },
      { type: "task.recur", id: "id3", recurrence: { kind: "daily", interval: 2, until: null } },
      { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-07"), time: null },
      { type: "task.recur", id: "id4", recurrence: weeklyOnMonday },
    ]);
    const week = (data: Data, hidden: string[] = []) => upcoming(data, "2026-12-14", "2026-12-20", hidden);

    it("리스트 걸러 보기가 적용된다", () => {
      expect(week(base)).toEqual([
        ["주간 보고", "2026-12-14", null],
        ["행사 점검", "2026-12-18", null],
        ["행사 점검", "2026-12-20", null],
      ]);
      expect(week(base, ["id1"])).toEqual([["주간 보고", "2026-12-14", null]]);
      expect(week(base, ["inbox"])).toEqual([
        ["행사 점검", "2026-12-18", null],
        ["행사 점검", "2026-12-20", null],
      ]);
    });

    it("휴지통에 있는 반복 할 일은 그리지 않고, 복원하면 다시 그린다. 업무와 함께 지워도 같다", () => {
      const deleted = apply(base, { type: "task.delete", id: "id4" }, ctx());
      expect(week(deleted).map(([title]) => title)).toEqual(["행사 점검", "행사 점검"]);
      expect(week(apply(deleted, { type: "task.restore", id: "id4" }, ctx())).map(([title]) => title)).toEqual([
        "주간 보고",
        "행사 점검",
        "행사 점검",
      ]);

      expect(week(apply(base, { type: "project.delete", id: "id2" }, ctx())).map(([title]) => title)).toEqual([
        "주간 보고",
      ]);
    });

    it("완료한 할 일과 완료한 업무의 할 일(반복이 끝났다)은 그리지 않는다. 반복을 없애도 그리지 않는다", () => {
      expect(week(apply(base, { type: "project.complete", id: "id2" }, ctx())).map(([title]) => title)).toEqual([
        "주간 보고",
      ]);
      expect(
        week(apply(base, { type: "task.recur", id: "id4", recurrence: null }, ctx())).map(([title]) => title),
      ).toEqual(["행사 점검", "행사 점검"]);

      const checked = apply(base, { type: "task.toggle", id: "id4" }, ctx());
      expect(week(checked).map(([title]) => title)).toEqual(["행사 점검", "행사 점검"]);
    });
  });

  it("오늘·다음 7일 범위에는 앞으로의 반복 일정이 나오지 않는다", () => {
    const data = run([
      { type: "task.create", title: "메일 정리", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.recur", id: "id1", recurrence: { kind: "daily", interval: 1, until: null } },
    ]);

    expect(upcoming(data, "2026-12-07", "2026-12-13").map(([, date]) => date)).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(outline(data, { kind: "today" })).toEqual([["ongoing", ["메일 정리"]]]);
    expect(outline(data, { kind: "next7" })).toEqual([["date", ["메일 정리"]]]);
  });

  it("같은 날 안의 순서는 할 일과 같다: 시각 없는 것 우선순위 순(같으면 만든 순서), 그다음 시각 순", () => {
    const data = run([
      { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-10"), time: "09:30" },
      { type: "task.recur", id: "id1", recurrence: { kind: "daily", interval: 1, until: null } },
      { type: "task.create", title: "메일 정리", projectId: null, ...day("2026-12-10"), time: null },
      { type: "task.recur", id: "id2", recurrence: { kind: "daily", interval: 1, until: null } },
      { type: "task.create", title: "행사 확인", projectId: null, ...day("2026-12-10"), time: null },
      { type: "task.recur", id: "id3", recurrence: { kind: "daily", interval: 1, until: null } },
      { type: "task.update", id: "id3", patch: { priority: "high" } },
      { type: "task.create", title: "출근 준비", projectId: null, ...day("2026-12-10"), time: "08:00" },
      { type: "task.recur", id: "id4", recurrence: { kind: "daily", interval: 1, until: null } },
    ]);

    expect(upcoming(data, "2026-12-11", "2026-12-12")).toEqual([
      ["행사 확인", "2026-12-11", null],
      ["메일 정리", "2026-12-11", null],
      ["출근 준비", "2026-12-11", "08:00"],
      ["팀 모임", "2026-12-11", "09:30"],
      ["행사 확인", "2026-12-12", null],
      ["메일 정리", "2026-12-12", null],
      ["출근 준비", "2026-12-12", "08:00"],
      ["팀 모임", "2026-12-12", "09:30"],
    ]);
  });

  it("일정 id는 할 일 id와 날짜로 만들어 업무·할 일 id와 겹치지 않고, 누르면 지금 열린 반복 할 일(taskId)을 연다", () => {
    const data = run([
      { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
      { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
    ]);

    const cal = calendar(data, { hidden: [], range: { first: "2026-12-14", last: "2026-12-27" } }, TODAY, NO_HOLIDAYS);
    expect(cal.upcoming.map((u) => [u.id, u.taskId, u.filterKey])).toEqual([["id1@2026-12-21", "id1", "inbox"]]);
    expect(calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS).upcoming).toEqual([]);
  });
});

describe("타임라인", () => {
  const lanes = (data: Data) =>
    timeline(data, TODAY, NO_HOLIDAYS).groups.map((g) => [g.area?.name ?? null, g.projects.map((p) => p.name)]);

  it("리스트마다 묶고 순서는 사이드바와 같다. 미분류는 맨 아래, 묶음 안은 마감 순(같으면 이름 순)이다", () => {
    const data = run([
      { type: "area.create", name: "회사" },
      { type: "area.create", name: "동호회" },
      { type: "project.create", name: "미분류 업무", areaId: null, start: null, due: "2026-12-10" },
      { type: "project.create", name: "설문 조사", areaId: "id2", start: "2026-12-01", due: "2026-12-20" },
      { type: "project.create", name: "워크숍 준비", areaId: "id1", start: "2026-12-01", due: "2026-12-18" },
      { type: "project.create", name: "교육 일정", areaId: "id1", start: null, due: "2026-12-11" },
      { type: "project.create", name: "송년회 계획", areaId: "id1", start: null, due: "2026-12-18" },
    ]);

    expect(lanes(data)).toEqual([
      ["회사", ["교육 일정", "송년회 계획", "워크숍 준비"]],
      ["동호회", ["설문 조사"]],
      [null, ["미분류 업무"]],
    ]);
  });

  it("완료한 업무와 휴지통의 업무는 빠지고, 진행 중인 업무가 없는 리스트·미분류는 머리줄도 없다", () => {
    const base = run([
      { type: "area.create", name: "빈 리스트" },
      { type: "area.create", name: "끝낸 리스트" },
      { type: "area.create", name: "회사" },
      { type: "project.create", name: "끝낸 업무", areaId: "id2", start: null, due: "2026-12-10" },
      { type: "project.create", name: "지운 업무", areaId: "id3", start: null, due: "2026-12-10" },
      { type: "project.create", name: "워크숍 준비", areaId: "id3", start: null, due: "2026-12-18" },
      { type: "project.create", name: "지운 미분류 업무", areaId: null, start: null, due: "2026-12-10" },
    ]);
    const data = run(
      [
        { type: "project.complete", id: projectId(base, "끝낸 업무") },
        { type: "project.delete", id: projectId(base, "지운 업무") },
        { type: "project.delete", id: projectId(base, "지운 미분류 업무") },
      ],
      ctx(),
      base,
    );

    expect(lanes(data)).toEqual([["회사", ["워크숍 준비"]]]);
    expect(lanes(apply(data, { type: "project.complete", id: projectId(base, "워크숍 준비") }, ctx()))).toEqual([]);
  });

  it("줄마다 시작일(없으면 null), 마감, 진행률, 다른 질의와 같은 남은 기간, 마감 초과, 끌 수 있는지를 준다", () => {
    const base = run([
      { type: "project.create", name: "워크숍 준비", areaId: null, start: "2026-12-01", due: "2026-12-18" },
      { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-11" },
      { type: "project.create", name: "교육 일정", areaId: null, start: "2026-11-24", due: "2026-12-08" },
      { type: "task.create", title: "숙소 예약", projectId: "id1", ...day(null), time: null },
      { type: "task.create", title: "워크숍 장소", projectId: "id1", ...day(null), time: null },
      { type: "task.create", title: "PT", projectId: "id1", ...day(null), time: null },
      { type: "task.create", title: "지운 할 일", projectId: "id1", ...day(null), time: null },
    ]);
    const data = run(
      [
        { type: "task.toggle", id: taskId(base, "숙소 예약") },
        { type: "task.delete", id: taskId(base, "지운 할 일") },
      ],
      ctx(),
      base,
    );

    const rows = timeline(data, TODAY, NO_HOLIDAYS).groups[0].projects.map(
      ({ id, name, period, progress, remaining, movable }) => ({ id, name, ...period, progress, remaining, movable }),
    );

    expect(rows).toEqual([
      {
        id: "id3",
        name: "교육 일정",
        start: "2026-11-24",
        due: "2026-12-08",
        progress: { done: 0, total: 0 },
        remaining: { days: -1, label: "D+1", businessDays: 0, state: "overdue", noHolidayInfo: false },
        movable: true,
      },
      {
        id: "id2",
        name: "설문 조사",
        start: null,
        due: "2026-12-11",
        progress: { done: 0, total: 0 },
        remaining: { days: 2, label: "D-2", businessDays: 2, state: "soon", noHolidayInfo: false },
        movable: true,
      },
      {
        id: "id1",
        name: "워크숍 준비",
        start: "2026-12-01",
        due: "2026-12-18",
        progress: { done: 1, total: 3 },
        remaining: { days: 9, label: "D-9", businessDays: 7, state: "normal", noHolidayInfo: false },
        movable: true,
      },
    ]);
    expect(rows.map((row) => row.remaining)).toEqual(
      sidebar(data, TODAY, NO_HOLIDAYS).unclassified.map((p) => p.remaining),
    );
  });

  describe("보이는 기간은 표시할 업무의 날짜와 오늘을 모두 담고 앞뒤로 2주 여유를 둔다", () => {
    it("가장 이른 시작일부터 가장 늦은 마감까지", () => {
      const data = run([
        { type: "project.create", name: "지난달 시작", areaId: null, start: "2026-11-20", due: "2026-12-15" },
        { type: "project.create", name: "내년 마감", areaId: null, start: null, due: "2027-01-08" },
      ]);
      expect(timeline(data, TODAY, NO_HOLIDAYS).range).toEqual({ first: "2026-11-06", last: "2027-01-22" });
    });

    it("오늘이 업무 날짜 밖에 있어도 담는다. 시작일 없는 업무는 마감만 본다", () => {
      const data = run([
        { type: "project.create", name: "다음 달 업무", areaId: null, start: "2027-01-04", due: "2027-01-15" },
        { type: "project.create", name: "시작일 없음", areaId: null, start: null, due: "2027-01-06" },
      ]);
      expect(timeline(data, TODAY, NO_HOLIDAYS).range).toEqual({ first: "2026-11-25", last: "2027-01-29" });
      const past = run([
        { type: "project.create", name: "지난 업무", areaId: null, start: "2026-11-02", due: "2026-11-30" },
      ]);
      expect(timeline(past, TODAY, NO_HOLIDAYS).range).toEqual({ first: "2026-10-19", last: "2026-12-23" });
    });

    it("완료한 업무와 휴지통의 업무 날짜는 보지 않는다. 업무가 없으면 오늘 앞뒤 2주다", () => {
      const base = run([
        { type: "project.create", name: "끝낸 업무", areaId: null, start: "2026-10-01", due: "2026-10-31" },
        { type: "project.create", name: "지운 업무", areaId: null, start: null, due: "2027-03-01" },
      ]);
      const data = run(
        [
          { type: "project.complete", id: projectId(base, "끝낸 업무") },
          { type: "project.delete", id: projectId(base, "지운 업무") },
        ],
        ctx(),
        base,
      );

      expect(timeline(data, TODAY, NO_HOLIDAYS).range).toEqual({ first: "2026-11-25", last: "2026-12-23" });
      expect(timeline(emptyData(), TODAY, NO_HOLIDAYS).range).toEqual({ first: "2026-11-25", last: "2026-12-23" });
    });
  });

  it("보이는 기간 안의 쉬는 날을 캘린더와 같은 모양(쉬는 날인지, 공휴일 이름)으로 준다", () => {
    const HOLIDAYS: HolidayList = {
      coveredYears: [2026, 2027],
      holidays: [
        { date: "2026-11-20", name: "기간 앞 공휴일" },
        { date: "2026-12-19", name: "토요일 공휴일" },
        { date: "2026-12-25", name: "기독탄신일" },
        { date: "2027-01-01", name: "1월 1일" },
      ],
    };
    const data = run([
      { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-17" },
      { type: "dayOff.add", date: "2026-12-14" },
      { type: "dayOff.remove", date: "2026-12-25" },
    ]);

    const view = timeline(data, TODAY, HOLIDAYS);

    expect(view.range).toEqual({ first: "2026-11-25", last: "2026-12-31" });
    expect(view.days).toEqual([
      { date: "2026-12-14", dayOff: true, holiday: null },
      { date: "2026-12-19", dayOff: true, holiday: "토요일 공휴일" },
      { date: "2026-12-25", dayOff: false, holiday: "기독탄신일" },
    ]);
    expect(view.days).toEqual(
      calendar(data, { hidden: [] }, TODAY, HOLIDAYS).days.filter(
        (d) => d.date >= "2026-11-25" && d.date <= "2026-12-31",
      ),
    );
  });
});

describe("타임라인에서 끌어서 기간 바꾸기", () => {
  const base = run([
    { type: "project.create", name: "워크숍 준비", areaId: null, start: "2026-12-01", due: "2026-12-18" },
  ]);
  const bar = (data: Data) =>
    timeline(data, TODAY, NO_HOLIDAYS).groups[0].projects.map((p) => [p.name, p.period.start, p.period.due])[0];

  it("왼쪽 끝을 끌면 시작일만 바뀐다. 마감과 같은 날까지 당길 수 있고, 실행 취소 한 단계다", () => {
    const later = record(
      startHistory(base),
      { type: "project.update", id: "id1", patch: { start: "2026-12-07" } },
      ctx(),
    );
    const earlier = apply(base, { type: "project.update", id: "id1", patch: { start: "2026-11-26" } }, ctx());
    const oneDay = apply(base, { type: "project.update", id: "id1", patch: { start: "2026-12-18" } }, ctx());

    expect(bar(later.data)).toEqual(["워크숍 준비", "2026-12-07", "2026-12-18"]);
    expect(bar(undo(later).data)).toEqual(["워크숍 준비", "2026-12-01", "2026-12-18"]);
    expect(bar(earlier)).toEqual(["워크숍 준비", "2026-11-26", "2026-12-18"]);
    expect(bar(oneDay)).toEqual(["워크숍 준비", "2026-12-18", "2026-12-18"]);
  });

  it("시작일을 마감 뒤로 끌거나 마감을 시작일 앞으로 끌면 start-after-due로 거부하고, 데이터와 실행 취소 이력은 그대로다", () => {
    const history = startHistory(base);

    expect(() => record(history, { type: "project.update", id: "id1", patch: { start: "2026-12-19" } }, ctx())).toThrow(
      new DomainError("start-after-due"),
    );
    expect(() => record(history, { type: "project.update", id: "id1", patch: { due: "2026-11-30" } }, ctx())).toThrow(
      new DomainError("start-after-due"),
    );
    expect(bar(history.data)).toEqual(["워크숍 준비", "2026-12-01", "2026-12-18"]);
    expect(undo(history)).toBe(history);
  });
});

describe("메뉴 막대 아이콘의 메뉴", () => {
  const menuOutline = (data: Data, today = TODAY) =>
    menuBar(data, today, NO_HOLIDAYS).groups.map((g) => [
      g.kind,
      g.tasks.map((t) => [t.time, t.title].filter(Boolean).join(" ")),
    ]);

  it("오늘 범위와 같이 밀린 할 일, 오늘 할 일 순으로 묶고 순서도 같다. 오늘 끝낸 일과 다른 날 할 일은 없다", () => {
    const base = run([
      { type: "project.create", name: "신년 워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
      { type: "task.create", title: "일정 조율", projectId: "id1", ...day("2026-12-09"), time: null },
      { type: "task.create", title: "리뷰 회의", projectId: null, ...day("2026-12-09"), time: "16:00" },
      { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" },
      { type: "task.create", title: "명단 확인", projectId: "id1", ...day("2026-12-07"), time: null },
      { type: "task.create", title: "지난주 보고", projectId: null, ...day("2026-12-04"), time: "10:00" },
      { type: "task.create", title: "내일 할 일", projectId: null, ...day("2026-12-10"), time: null },
      { type: "task.create", title: "날짜 없는 일", projectId: null, ...day(null), time: null },
      { type: "task.create", title: "끝낸 일", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "지운 일", projectId: null, ...day("2026-12-09"), time: null },
    ]);
    const data = run(
      [
        { type: "task.toggle", id: taskId(base, "끝낸 일") },
        { type: "task.delete", id: taskId(base, "지운 일") },
      ],
      ctx(),
      base,
    );

    expect(menuOutline(data)).toEqual([
      ["slipped", ["10:00 지난주 보고", "명단 확인"]],
      ["ongoing", ["일정 조율", "09:30 팀 모임", "16:00 리뷰 회의"]],
    ]);
    expect(menuBar(data, TODAY, NO_HOLIDAYS).groups[1].tasks[1]).toEqual({
      id: taskId(data, "팀 모임"),
      title: "팀 모임",
      time: "09:30",
    });
  });

  describe("할 일이 10개를 넘으면 앞의 10개만 주고 남은 수를 준다. 전체 수는 사이드바의 오늘 개수와 같다", () => {
    const tasksOn = (prefix: string, date: string, n: number): Command[] =>
      Array.from({ length: n }, (_, i) => ({
        type: "task.create",
        title: `${prefix} ${i + 1}`,
        projectId: null,
        ...day(date),
        time: null,
      }));

    it("밀린 할 일 7개와 오늘 할 일 6개: 밀린 7개, 오늘 3개, 남은 3개, 전체 13개", () => {
      const data = run([...tasksOn("밀린 일", "2026-12-08", 7), ...tasksOn("오늘 일", "2026-12-09", 6)]);
      const view = menuBar(data, TODAY, NO_HOLIDAYS);

      expect(menuOutline(data)).toEqual([
        ["slipped", ["밀린 일 1", "밀린 일 2", "밀린 일 3", "밀린 일 4", "밀린 일 5", "밀린 일 6", "밀린 일 7"]],
        ["ongoing", ["오늘 일 1", "오늘 일 2", "오늘 일 3"]],
      ]);
      expect([view.more, view.total]).toEqual([3, 13]);
      expect(view.total).toBe(sidebar(data, TODAY, NO_HOLIDAYS).counts.today);
    });

    it("밀린 할 일만으로 10개가 차면 오늘 묶음은 없다", () => {
      const data = run([...tasksOn("밀린 일", "2026-12-07", 12), ...tasksOn("오늘 일", "2026-12-09", 2)]);
      const view = menuBar(data, TODAY, NO_HOLIDAYS);

      expect(view.groups.map((g) => [g.kind, g.tasks.length])).toEqual([["slipped", 10]]);
      expect([view.more, view.total]).toEqual([4, 14]);
    });

    it("딱 10개면 남은 수는 0이다", () => {
      const data = run([...tasksOn("밀린 일", "2026-12-08", 4), ...tasksOn("오늘 일", "2026-12-09", 6)]);
      const view = menuBar(data, TODAY, NO_HOLIDAYS);

      expect(view.groups.map((g) => [g.kind, g.tasks.length])).toEqual([
        ["slipped", 4],
        ["ongoing", 6],
      ]);
      expect([view.more, view.total]).toEqual([0, 10]);
    });
  });

  it("오늘 범위에 할 일이 없으면 묶음이 없고 수는 0이다(오늘 끝낸 일만 있어도 같다)", () => {
    const base = run([
      { type: "task.create", title: "끝낸 일", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "내일 할 일", projectId: null, ...day("2026-12-10"), time: null },
    ]);
    const data = apply(base, { type: "task.toggle", id: taskId(base, "끝낸 일") }, ctx());

    expect(menuBar(emptyData(), TODAY, NO_HOLIDAYS)).toEqual({ groups: [], more: 0, total: 0 });
    expect(menuBar(data, TODAY, NO_HOLIDAYS)).toEqual({ groups: [], more: 0, total: 0 });
  });

  it("날짜가 바뀌면 그 날을 기준으로 다시 묶는다: 끝내지 못한 오늘 할 일은 밀린 할 일이 되고 내일 할 일이 오늘 할 일이 된다", () => {
    const data = run([
      { type: "task.create", title: "오늘 할 일", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "내일 할 일", projectId: null, ...day("2026-12-10"), time: "09:00" },
    ]);

    expect(menuOutline(data, "2026-12-09")).toEqual([["ongoing", ["오늘 할 일"]]]);
    expect(menuOutline(data, "2026-12-10")).toEqual([
      ["slipped", ["오늘 할 일"]],
      ["ongoing", ["09:00 내일 할 일"]],
    ]);
    expect(menuBar(data, "2026-12-10", NO_HOLIDAYS).total).toBe(2);
  });

  it("메뉴에서 반복 할 일을 체크하면(task.toggle) 체크리스트에서와 같이 다음 할 일이 생기고, 실행 취소 한 단계로 되돌린다", () => {
    const base = run([
      { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" },
      { type: "task.recur", id: "id1", recurrence: { kind: "daily", interval: 1, until: null } },
    ]);
    const id = menuBar(base, TODAY, NO_HOLIDAYS).groups[0].tasks[0].id;
    const checked = record(startHistory(base), { type: "task.toggle", id }, ctx());

    expect(menuBar(checked.data, TODAY, NO_HOLIDAYS)).toEqual({ groups: [], more: 0, total: 0 });
    expect(outline(checked.data, { kind: "next7" })).toEqual([
      ["date", ["팀 모임"]],
      ["done", ["팀 모임"]],
    ]);
    expect(menuOutline(undo(checked).data)).toEqual([["ongoing", ["09:30 팀 모임"]]]);
  });
});

describe("가져오기 확인 창의 개수", () => {
  it("리스트·업무·할 일 수를 센다. 완료한 것은 세고, 휴지통에 든 것은 세지 않는다", () => {
    const data = run([
      { type: "area.create", name: "회사" },
      { type: "area.create", name: "동호회" },
      { type: "project.create", name: "워크숍 안내", areaId: "id1", start: null, due: "2026-12-18" },
      { type: "project.create", name: "지운 업무", areaId: null, start: null, due: "2026-12-20" },
      { type: "project.create", name: "끝낸 업무", areaId: "id2", start: null, due: "2026-12-01" },
      { type: "task.create", title: "초안 검토", projectId: "id3", ...day(TODAY), time: null },
      { type: "task.create", title: "지운 업무의 할 일", projectId: "id4", ...day(null), time: null },
      { type: "task.create", title: "끝낸 할 일", projectId: null, ...day(TODAY), time: null },
      { type: "task.create", title: "지운 할 일", projectId: null, ...day(null), time: null },
      { type: "task.toggle", id: "id8" },
      { type: "project.complete", id: "id5" },
      { type: "project.delete", id: "id4" },
      { type: "task.delete", id: "id9" },
    ]);

    expect(dataCounts(data)).toEqual({ areas: 2, projects: 2, tasks: 2 });
    expect(dataCounts(emptyData())).toEqual({ areas: 0, projects: 0, tasks: 0 });
  });
});

describe("검색", () => {
  const base = run([
    {
      type: "project.create",
      name: "워크숍 안내",
      areaId: null,
      start: null,
      due: "2026-12-18",
      memo: "PT 자료 링크",
    },
    { type: "task.create", title: "pt 연습하기", projectId: "id1", ...day(null), time: null },
    { type: "task.create", title: "회의", projectId: null, ...day(null), time: null, memo: "PT 일정 공유" },
    { type: "task.create", title: "끝난 PT 준비", projectId: null, ...day(null), time: null },
  ]);
  const data = apply(base, { type: "task.toggle", id: taskId(base, "끝난 PT 준비") }, ctx());

  it("업무 이름, 할 일 제목, 메모를 대소문자 없이 찾고, 완료된 것은 뒤에 둔다", () => {
    expect(search(data, " Pt ", TODAY, NO_HOLIDAYS).map((r) => [r.kind, r.title, r.done])).toEqual([
      ["project", "워크숍 안내", false],
      ["task", "pt 연습하기", false],
      ["task", "회의", false],
      ["task", "끝난 PT 준비", true],
    ]);
  });

  it("메모에 마크다운 이스케이프로 저장된 기호도 화면에 보이는 글자로 찾는다", () => {
    const escaped = run([
      {
        type: "task.create",
        title: "표",
        projectId: null,
        ...day(null),
        time: null,
        memo: "3층\\_회의실\\_예약 \\[초안\\]",
      },
    ]);

    expect(search(escaped, "3층_회의실_예약 [초안]", TODAY, NO_HOLIDAYS).map((r) => r.title)).toEqual(["표"]);
  });

  it("빈 검색어는 아무것도 찾지 않는다", () => {
    expect(search(data, "  ", TODAY, NO_HOLIDAYS)).toEqual([]);
  });
});

describe("상세", () => {
  const data = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18", memo: "# 배경" },
    { type: "task.create", title: "질문 답변", projectId: "id2", ...day("2026-12-19"), time: null },
  ]);

  it("업무 상세는 고칠 수 있는 값과 남은 기간·진행률을 함께 준다", () => {
    expect(detail(data, { kind: "project", id: "id2" }, TODAY, NO_HOLIDAYS)).toMatchObject({
      kind: "project",
      project: { name: "워크숍 준비", areaId: "id1", due: "2026-12-18", memo: "# 배경" },
      row: { remaining: { label: "D-9" }, progress: { done: 0, total: 1 } },
    });
  });

  it("업무 상세는 완료한 날을 준다. 완료 전과 되돌린 뒤에는 null이다", () => {
    const c = at(ctx(), "2026-12-10T18:30:00");
    const completed = apply(data, { type: "project.complete", id: "id2" }, c);
    const reopened = apply(completed, { type: "project.reopen", id: "id2" }, c);
    const completedOn = (d: Data) => {
      const result = detail(d, { kind: "project", id: "id2" }, TODAY, NO_HOLIDAYS);
      return result?.kind === "project" ? result.completedOn : "no-detail";
    };

    expect([data, completed, reopened].map(completedOn)).toEqual([null, "2026-12-10", null]);
  });

  it("할 일 상세는 업무 마감 뒤 경고를 함께 준다", () => {
    expect(detail(data, { kind: "task", id: "id3" }, TODAY, NO_HOLIDAYS)).toMatchObject({
      kind: "task",
      task: { title: "질문 답변", ...day("2026-12-19") },
      row: { outside: { before: 0, after: 1 }, project: { name: "워크숍 준비" } },
    });
  });

  it("할 일 상세는 옮길 수 있는 업무로 진행 중 업무와 현재 소속 업무를 준다", () => {
    const data = run([
      { type: "project.create", name: "진행 중 업무", areaId: null, start: null, due: "2026-12-20" },
      { type: "project.create", name: "끝난 업무", areaId: null, start: null, due: "2026-12-05" },
      { type: "project.create", name: "또 끝난 업무", areaId: null, start: null, due: "2026-12-06" },
      { type: "task.create", title: "끝난 업무의 일", projectId: "id2", ...day(null), time: null },
      { type: "project.complete", id: "id2" },
      { type: "project.complete", id: "id3" },
    ]);

    const result = detail(data, { kind: "task", id: "id4" }, TODAY, NO_HOLIDAYS);
    expect(result?.kind === "task" && result.projectOptions.map((p) => p.name)).toEqual(["진행 중 업무", "끝난 업무"]);
  });

  it("없는 항목이면 null을 준다", () => {
    expect(detail(data, { kind: "task", id: "nope" }, TODAY, NO_HOLIDAYS)).toBeNull();
  });

  it("할 일 상세는 반복을 정할 수 없는 이유를 반복 규칙 명령과 같은 판정으로 준다", () => {
    const c = ctx();
    const d = run(
      [
        { type: "project.create", name: "끝난 업무", areaId: null, start: null, due: "2026-12-20" },
        { type: "task.create", title: "다시 연 일", projectId: "id1", ...day("2026-12-10"), time: null },
        { type: "task.create", title: "날짜 없는 일", projectId: null, ...day(null), time: null },
        { type: "task.create", title: "끝낸 일", projectId: null, ...day("2026-12-10"), time: null },
        { type: "task.create", title: "반복할 일", projectId: null, ...day("2026-12-10"), time: null },
        { type: "task.toggle", id: "id4" },
        { type: "project.complete", id: "id1" },
        { type: "task.toggle", id: "id2" },
      ],
      c,
    );
    const blockedBy = (id: string) => {
      const result = detail(d, { kind: "task", id }, TODAY, NO_HOLIDAYS);
      return result?.kind === "task" ? result.recurBlockedBy : "no-detail";
    };
    const recurCode = (id: string) =>
      errorCodeOf(() =>
        apply(d, { type: "task.recur", id, recurrence: { kind: "daily", interval: 1, until: null } }, c),
      );

    const ids = ["id2", "id3", "id4", "id5"];
    expect(ids.map(blockedBy)).toEqual(["project-completed", "recurrence-needs-date", "task-completed", null]);
    expect(ids.map(recurCode)).toEqual(ids.map(blockedBy));
  });
});

describe("완료된 업무와 날짜 검증", () => {
  const base = run([
    { type: "project.create", name: "끝난 업무", areaId: null, start: null, due: "2026-12-08" },
    { type: "project.create", name: "진행 중 업무", areaId: null, start: null, due: "2026-12-20" },
    { type: "task.create", title: "기본함 일", projectId: null, ...day(null), time: null },
  ]);
  const data = apply(base, { type: "project.complete", id: "id1" }, ctx());
  const codeOf = (cmd: Command) => errorCodeOf(() => apply(data, cmd, ctx()));

  it("완료된 업무에는 할 일을 새로 만들거나 옮길 수 없다", () => {
    expect(codeOf({ type: "task.create", title: "새 일", projectId: "id1", ...day(null), time: null })).toBe(
      "project-completed",
    );
    expect(codeOf({ type: "task.update", id: "id3", patch: { projectId: "id1" } })).toBe("project-completed");
    expect(codeOf({ type: "quickAdd", scope: { kind: "project", projectId: "id1" }, title: "새 일" })).toBe(
      "project-completed",
    );
  });

  it("완료된 업무 범위에는 빠른 추가 입력창이 없다", () => {
    expect(scopeView(data, { kind: "project", projectId: "id1" }, TODAY, NO_HOLIDAYS).quickAdd).toBeNull();
    expect(scopeView(data, { kind: "project", projectId: "id2" }, TODAY, NO_HOLIDAYS).quickAdd).toEqual({
      creates: "task",
    });
  });

  it("달력에 없는 날짜는 마감·시작일로 쓸 수 없다", () => {
    expect(codeOf({ type: "project.create", name: "업무", areaId: null, start: null, due: "2026-02-31" })).toBe(
      "invalid-date",
    );
    expect(codeOf({ type: "project.create", name: "업무", areaId: null, start: "2026-13-01", due: "2026-12-20" })).toBe(
      "invalid-date",
    );
    expect(codeOf({ type: "task.create", title: "일", projectId: null, ...day("2026-02-30"), time: null })).toBe(
      "invalid-date",
    );
    expect(codeOf({ type: "task.update", id: "id3", patch: { ...day("not-a-date") } })).toBe("invalid-date");
  });
});

describe("사라진 범위", () => {
  const data = run([
    { type: "area.create", name: "회사" },
    { type: "project.create", name: "업무", areaId: "id1", start: null, due: "2026-12-20" },
  ]);

  it("있는 리스트·업무를 가리키는 범위는 그대로 둔다", () => {
    expect(resolveScope(data, { kind: "area", areaId: "id1" })).toEqual({ kind: "area", areaId: "id1" });
    expect(resolveScope(data, { kind: "project", projectId: "id2" })).toEqual({ kind: "project", projectId: "id2" });
    expect(resolveScope(data, { kind: "inbox" })).toEqual({ kind: "inbox" });
  });

  it("지워진 업무나 리스트를 가리키는 범위는 오늘로 돌린다", () => {
    const projectGone = apply(data, { type: "project.delete", id: "id2" }, ctx());
    expect(resolveScope(projectGone, { kind: "project", projectId: "id2" })).toEqual({ kind: "today" });
    const areaGone = apply(data, { type: "area.delete", id: "id1" }, ctx());
    expect(resolveScope(areaGone, { kind: "area", areaId: "id1" })).toEqual({ kind: "today" });
  });
});

describe("항목이 속한 범위", () => {
  const data = run([
    { type: "project.create", name: "업무", areaId: null, start: null, due: "2026-12-20" },
    { type: "task.create", title: "업무 안 일", projectId: "id1", ...day(null), time: null },
    { type: "task.create", title: "기본함 일", projectId: null, ...day(null), time: null },
  ]);

  it("업무는 그 업무 범위, 할 일은 소속 업무 범위(없으면 기본함)다", () => {
    expect(homeScopeOf(data, { kind: "project", id: "id1" })).toEqual({ kind: "project", projectId: "id1" });
    expect(homeScopeOf(data, { kind: "task", id: "id2" })).toEqual({ kind: "project", projectId: "id1" });
    expect(homeScopeOf(data, { kind: "task", id: "id3" })).toEqual({ kind: "inbox" });
  });
});

describe("실행 취소와 다시 실행", () => {
  it("할 일을 만든 뒤 실행 취소하면 사라지고, 다시 실행하면 돌아온다", () => {
    const made = recorded([{ type: "task.create", title: "보고서 쓰기", projectId: null, ...day(null), time: null }]);

    const undone = undo(made);

    expect(outline(undone.data, { kind: "inbox" })).toEqual([]);
    expect(outline(redo(undone).data, { kind: "inbox" })).toEqual([["open", ["보고서 쓰기"]]]);
  });

  it("실행 취소한 뒤 새 변경을 하면 다시 실행할 것이 없어진다", () => {
    const c = ctx();
    const undone = undo(
      recorded(
        [
          { type: "task.create", title: "보고서 쓰기", projectId: null, ...day(null), time: null },
          { type: "task.create", title: "메일 답장", projectId: null, ...day(null), time: null },
        ],
        c,
      ),
    );
    const changed = record(
      undone,
      { type: "task.create", title: "회의 준비", projectId: null, ...day(null), time: null },
      c,
    );

    expect(outline(redo(changed).data, { kind: "inbox" })).toEqual([["open", ["보고서 쓰기", "회의 준비"]]]);
  });

  it("최근 50단계까지만 실행 취소한다", () => {
    const titles = Array.from({ length: 51 }, (_, i) => `할 일 ${i + 1}`);
    let h = recorded(
      titles.map((title) => ({ type: "task.create", title, projectId: null, ...day(null), time: null })),
    );

    for (let i = 0; i < 60; i++) h = undo(h);

    expect(outline(h.data, { kind: "inbox" })).toEqual([["open", ["할 일 1"]]]);
  });

  describe("불러온 데이터에서 한 변경", () => {
    const loaded = run([
      { type: "area.create", name: "회사" },
      { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
      { type: "task.create", title: "숙소 예약", projectId: "id2", ...day("2026-12-10"), time: null },
      { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
    ]);
    const project = { kind: "project", projectId: "id2" } as const;
    function afterLoad(): Ctx {
      let n = 0;
      return { ...ctx(), newId: () => `new${++n}` };
    }
    const fromLoaded = (commands: Command[]) => recorded(commands, afterLoad(), loaded);

    it("앱을 켠 직후에는 실행 취소할 것도 다시 실행할 것도 없다", () => {
      const h = startHistory(loaded);
      expect(outline(undo(h).data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
      expect(outline(redo(h).data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
    });

    it("고치기·완료·옮기기를 한 단계씩 실행 취소하고 차례로 다시 실행한다", () => {
      const changed = fromLoaded([
        { type: "task.update", id: "id3", patch: { title: "숙소 예약 1차" } },
        { type: "task.toggle", id: "id3" },
        { type: "task.update", id: "id4", patch: { projectId: "id2" } },
      ]);
      expect(outline(changed.data, project)).toEqual([
        ["open", ["잡일"]],
        ["done", ["숙소 예약 1차"]],
      ]);

      const once = undo(changed);
      expect(outline(once.data, project)).toEqual([["done", ["숙소 예약 1차"]]]);
      const twice = undo(once);
      expect(outline(twice.data, project)).toEqual([["open", ["숙소 예약 1차"]]]);
      const thrice = undo(twice);
      expect(outline(thrice.data, project)).toEqual([["open", ["숙소 예약"]]]);

      expect(outline(redo(redo(redo(thrice))).data, project)).toEqual([
        ["open", ["잡일"]],
        ["done", ["숙소 예약 1차"]],
      ]);
    });

    it("규칙에 어긋난 명령은 기록하지 않고 DomainError를 던진다", () => {
      const h = fromLoaded([{ type: "task.update", id: "id4", patch: { title: "잡일 정리" } }]);
      expect(() =>
        record(
          h,
          { type: "project.create", name: "거꾸로 된 업무", areaId: null, start: "2026-12-20", due: "2026-12-10" },
          afterLoad(),
        ),
      ).toThrow(new DomainError("start-after-due"));
    });

    it("내용이 바뀌지 않는 명령은 단계로 남지 않고, 다시 실행할 것도 그대로 둔다", () => {
      const changed = fromLoaded([
        { type: "task.update", id: "id4", patch: { title: "잡일 정리" } },
        { type: "task.update", id: "id4", patch: { title: " 잡일 정리 " } },
      ]);
      expect(outline(undo(changed).data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);

      const same = record(undo(changed), { type: "task.update", id: "id4", patch: { title: "잡일 " } }, afterLoad());
      expect(outline(redo(same).data, { kind: "inbox" })).toEqual([["open", ["잡일 정리"]]]);
    });

    it("업무를 지운 것을 실행 취소하면 업무와 그 할 일이 돌아온다", () => {
      const undone = undo(fromLoaded([{ type: "project.delete", id: "id2" }]));
      expect(sidebar(undone.data, TODAY, NO_HOLIDAYS).areas[0].projects.map((p) => p.name)).toEqual(["워크숍 준비"]);
      expect(outline(undone.data, project)).toEqual([["open", ["숙소 예약"]]]);
    });

    it("리스트를 지운 것을 실행 취소하면 리스트와 그 업무가 돌아온다", () => {
      const deleted = fromLoaded([{ type: "area.delete", id: "id1" }]);
      expect(sidebar(deleted.data, TODAY, NO_HOLIDAYS)).toMatchObject({ areas: [], unclassified: [] });

      const nav = sidebar(undo(deleted).data, TODAY, NO_HOLIDAYS);
      expect(nav.areas.map((a) => [a.name, a.projects.map((p) => p.name)])).toEqual([["회사", ["워크숍 준비"]]]);
      expect(nav.unclassified).toEqual([]);
    });

    it("업무 완료는 한 단계다. 실행 취소하면 함께 완료된 할 일도 진행 중으로 돌아온다", () => {
      const undone = undo(fromLoaded([{ type: "project.complete", id: "id2" }]));
      expect(sidebar(undone.data, TODAY, NO_HOLIDAYS).areas[0].projects.map((p) => p.name)).toEqual(["워크숍 준비"]);
      expect(outline(undone.data, project)).toEqual([["open", ["숙소 예약"]]]);
    });

    it("실행 취소로 보고 있던 업무가 사라지면 그 범위는 오늘로 돌린다", () => {
      const made = fromLoaded([
        { type: "project.create", name: "새 업무", areaId: null, start: null, due: "2026-12-20" },
      ]);
      const madeId = projectId(made.data, "새 업무");

      expect(resolveScope(undo(made).data, { kind: "project", projectId: madeId })).toEqual({ kind: "today" });
      expect(detail(undo(made).data, { kind: "project", id: madeId }, TODAY, NO_HOLIDAYS)).toBeNull();
    });
  });
});

describe("우선순위", () => {
  const withPriority = (r: Row) => (r.kind === "task" && r.priority !== "none" ? `${r.title}(${r.priority})` : r.title);

  it("새 할 일은 우선순위 없음이고, 높음·보통·낮음·없음으로 바꿀 수 있다", () => {
    const made = run([{ type: "task.create", title: "보고서 쓰기", projectId: null, ...day(null), time: null }]);
    const priorityOf = (data: Data) => {
      const d = detail(data, { kind: "task", id: "id1" }, TODAY, NO_HOLIDAYS);
      return d?.kind === "task" ? d.row.priority : undefined;
    };
    expect(priorityOf(made)).toBe("none");

    const high = apply(made, { type: "task.update", id: "id1", patch: { priority: "high" } }, ctx());
    expect(outline(high, { kind: "inbox" }, withPriority)).toEqual([["open", ["보고서 쓰기(high)"]]]);
    const low = apply(high, { type: "task.update", id: "id1", patch: { priority: "low" } }, ctx());
    expect(priorityOf(low)).toBe("low");
    const none = apply(low, { type: "task.update", id: "id1", patch: { priority: "none" } }, ctx());
    expect(outline(none, { kind: "inbox" }, withPriority)).toEqual([["open", ["보고서 쓰기"]]]);
  });

  function tasksWith(
    specs: { title: string; start: string | null; due: string | null; time?: string; priority?: Priority }[],
    projectId: string | null = null,
    start: Data = emptyData(),
  ) {
    const c = ctx();
    let data = start;
    for (const s of specs) {
      data = apply(
        data,
        { type: "task.create", title: s.title, projectId, start: s.start, due: s.due, time: s.time ?? null },
        c,
      );
      if (s.priority)
        data = apply(data, { type: "task.update", id: taskId(data, s.title), patch: { priority: s.priority } }, c);
    }
    return data;
  }

  it("같은 날 안에서 시각 없는 할 일은 높음→보통→낮음→없음, 같으면 만든 순서다. 시각 있는 할 일은 그 뒤에 시각 순이다", () => {
    const data = tasksWith([
      { title: "리뷰 회의", ...day("2026-12-09"), time: "16:00", priority: "high" },
      { title: "메일 답장", ...day("2026-12-09") },
      { title: "경비 정리", ...day("2026-12-09"), priority: "low" },
      { title: "행사 확인", ...day("2026-12-09"), priority: "high" },
      { title: "팀 모임", ...day("2026-12-09"), time: "09:30", priority: "low" },
      { title: "문서 검토", ...day("2026-12-09"), priority: "medium" },
      { title: "긴급 연락", ...day("2026-12-09"), priority: "high" },
      { title: "자료 찾기", ...day("2026-12-09") },
    ]);

    expect(outline(data, { kind: "today" }, withPriority)).toEqual([
      [
        "ongoing",
        [
          "행사 확인(high)",
          "긴급 연락(high)",
          "문서 검토(medium)",
          "경비 정리(low)",
          "메일 답장",
          "자료 찾기",
          "팀 모임(low)",
          "리뷰 회의(high)",
        ],
      ],
    ]);
  });

  it("날짜 없는 할 일끼리도 우선순위 순, 같으면 만든 순서다. 날짜 있는 할 일 뒤에 온다", () => {
    const data = tasksWith([
      { title: "책상 정리", ...day(null) },
      { title: "내일 회의 준비", ...day("2026-12-10"), priority: "low" },
      { title: "자료 요청", ...day(null), priority: "medium" },
      { title: "신청서 확인", ...day(null), priority: "high" },
      { title: "모레 발표", ...day("2026-12-11") },
      { title: "내일 보고", ...day("2026-12-10"), priority: "high" },
      { title: "명함 신청", ...day(null), priority: "medium" },
    ]);

    expect(outline(data, { kind: "inbox" }, withPriority)).toEqual([
      [
        "open",
        [
          "내일 보고(high)",
          "내일 회의 준비(low)",
          "모레 발표",
          "신청서 확인(high)",
          "자료 요청(medium)",
          "명함 신청(medium)",
          "책상 정리",
        ],
      ],
    ]);
  });

  it("업무 범위, 다음 7일의 날짜별 묶음, 밀린 할 일에도 같은 정렬이 적용된다", () => {
    const project = run([
      { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
    ]);
    const data = tasksWith(
      [
        { title: "지난주 정리", ...day("2026-12-07") },
        { title: "지난주 행사 보고", ...day("2026-12-07"), priority: "high" },
        { title: "어제 연습", ...day("2026-12-08") },
        { title: "내일 PT", ...day("2026-12-10"), priority: "low" },
        { title: "내일 행사", ...day("2026-12-10"), priority: "high" },
        { title: "날짜 없는 조사", ...day(null) },
        { title: "날짜 없는 정리", ...day(null), priority: "medium" },
      ],
      "id1",
      project,
    );

    expect(outline(data, { kind: "project", projectId: "id1" }, withPriority)).toEqual([
      [
        "open",
        [
          "지난주 행사 보고(high)",
          "지난주 정리",
          "어제 연습",
          "내일 행사(high)",
          "내일 PT(low)",
          "날짜 없는 정리(medium)",
          "날짜 없는 조사",
        ],
      ],
    ]);
    expect(outline(data, { kind: "next7" }, withPriority)).toEqual([
      ["slipped", ["지난주 행사 보고(high)", "지난주 정리", "어제 연습"]],
      ["date", ["내일 행사(high)", "내일 PT(low)"]],
    ]);
  });

  it("우선순위 바꾸기는 실행 취소 한 단계다", () => {
    const h = recorded([
      { type: "task.create", title: "행사 확인", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "메일 답장", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.update", id: "id2", patch: { priority: "high" } },
    ]);
    expect(outline(h.data, { kind: "today" }, withPriority)).toEqual([["ongoing", ["메일 답장(high)", "행사 확인"]]]);

    const undone = undo(h);
    expect(outline(undone.data, { kind: "today" }, withPriority)).toEqual([["ongoing", ["행사 확인", "메일 답장"]]]);
    expect(outline(redo(undone).data, { kind: "today" }, withPriority)).toEqual([
      ["ongoing", ["메일 답장(high)", "행사 확인"]],
    ]);
  });

  it("정해진 네 값이 아닌 우선순위는 거부한다", () => {
    const made = run([{ type: "task.create", title: "보고서 쓰기", projectId: null, ...day(null), time: null }]);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 타입이 막는 틀린 우선순위를 일부러 넣어 apply의 확인을 본다
    const bad = { type: "task.update", id: "id1", patch: { priority: "urgent" } } as unknown as Command;
    expect(() => apply(made, bad, ctx())).toThrow(new DomainError("invalid-priority"));
  });
});

describe("태그", () => {
  const tagNames = (data: Data) => sidebar(data, TODAY, NO_HOLIDAYS).tags.map((t) => t.name);
  const tagIdOf = (data: Data, name: string) => {
    const tag = sidebar(data, TODAY, NO_HOLIDAYS).tags.find((t) => t.name === name);
    if (!tag) throw new Error(`태그가 없다: ${name}`);
    return tag.id;
  };

  const withTags = (r: Row) => (r.kind === "task" ? [r.title, ...r.tags.map((t) => `#${t.name}`)].join(" ") : r.title);

  it("이름을 넣어 붙이면 없는 태그는 새로 생기고, 있는 태그는 다시 쓴다. 여러 개를 붙이고 뗄 수 있다", () => {
    const data = run([
      { type: "task.create", title: "주간 보고", projectId: null, ...day(null), time: null },
      { type: "task.create", title: "자료 리뷰", projectId: null, ...day(null), time: null },
      { type: "task.tag", id: "id1", name: " 회의 " },
      { type: "task.tag", id: "id1", name: "대기 중" },
      { type: "task.tag", id: "id2", name: "회의" },
    ]);
    expect(outline(data, { kind: "inbox" }, withTags)).toEqual([
      ["open", ["주간 보고 #회의 #대기 중", "자료 리뷰 #회의"]],
    ]);
    expect(tagNames(data)).toEqual(["대기 중", "회의"]);

    const untagged = apply(data, { type: "task.untag", id: "id1", tagId: tagIdOf(data, "회의") }, ctx());
    expect(outline(untagged, { kind: "inbox" }, withTags)).toEqual([
      ["open", ["주간 보고 #대기 중", "자료 리뷰 #회의"]],
    ]);
  });

  it("태그 범위는 그 태그가 붙은 진행 중인 할 일을 시작하는 날 순(같은 날은 다른 범위와 같은 정렬)으로 보여 준다", () => {
    const base = run([
      { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
      { type: "task.create", title: "날짜 없는 회의 메모", projectId: null, ...day(null), time: null },
      { type: "task.create", title: "리뷰 회의", projectId: "id1", ...day("2026-12-10"), time: "16:00" },
      { type: "task.create", title: "첫 회의", projectId: "id1", ...day("2026-12-10"), time: null },
      { type: "task.create", title: "지난주 마무리", projectId: null, ...day("2026-12-07"), time: null },
      { type: "task.create", title: "끝난 회의", projectId: null, ...day("2026-12-08"), time: null },
      { type: "task.create", title: "태그 없는 일", projectId: null, ...day("2026-12-09"), time: null },
      { type: "task.create", title: "내일 팀 모임", projectId: null, ...day("2026-12-10"), time: null },
      { type: "task.tag", id: "id2", name: "회의" },
      { type: "task.tag", id: "id3", name: "회의" },
      { type: "task.tag", id: "id4", name: "회의" },
      { type: "task.tag", id: "id5", name: "회의" },
      { type: "task.tag", id: "id6", name: "회의" },
      { type: "task.tag", id: "id8", name: "회의" },
      { type: "task.toggle", id: "id6" },
      { type: "task.update", id: "id8", patch: { priority: "high" } },
    ]);
    const scope: Scope = { kind: "tag", tagId: tagIdOf(base, "회의") };

    expect(outline(base, scope, withTags)).toEqual([
      [
        "open",
        ["지난주 마무리 #회의", "내일 팀 모임 #회의", "첫 회의 #회의", "리뷰 회의 #회의", "날짜 없는 회의 메모 #회의"],
      ],
    ]);
    expect(sidebar(base, TODAY, NO_HOLIDAYS).tags.map((t) => [t.name, t.count])).toEqual([["회의", 5]]);
    const row = scopeView(base, scope, TODAY, NO_HOLIDAYS).groups[0].rows[3];
    expect(row).toMatchObject({
      title: "리뷰 회의",
      project: { name: "워크숍 준비" },
    });
  });

  it("사이드바 태그의 개수는 태그마다 그 태그 범위가 보여 주는 할 일 수와 같다(완료·휴지통·업무 완료로 끝난 할 일은 세지 않는다)", () => {
    const c = ctx();
    const data = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
        { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-20" },
        { type: "project.create", name: "끝난 업무", areaId: null, start: null, due: "2026-12-20" },
        { type: "task.create", title: "리뷰 회의", projectId: "id1", ...day("2026-12-10"), time: null },
        { type: "task.create", title: "설문 회의", projectId: "id2", ...day(null), time: null },
        { type: "task.create", title: "기본함 회의", projectId: null, ...day("2026-12-07"), time: null },
        { type: "task.create", title: "끝난 회의", projectId: null, ...day(null), time: null },
        { type: "task.create", title: "지운 회의", projectId: null, ...day(null), time: null },
        { type: "task.create", title: "끝난 업무의 회의", projectId: "id3", ...day(null), time: null },
        { type: "task.tag", id: "id4", name: "회의" },
        { type: "task.tag", id: "id4", name: "검토 요청" },
        { type: "task.tag", id: "id5", name: "회의" },
        { type: "task.tag", id: "id6", name: "회의" },
        { type: "task.tag", id: "id6", name: "대기 중" },
        { type: "task.tag", id: "id7", name: "회의" },
        { type: "task.tag", id: "id8", name: "회의" },
        { type: "task.tag", id: "id8", name: "지운 것만" },
        { type: "task.tag", id: "id9", name: "회의" },
        { type: "task.toggle", id: "id7" },
        { type: "task.delete", id: "id8" },
        { type: "project.delete", id: "id2" },
        { type: "project.complete", id: "id3" },
      ],
      c,
    );

    const tags = sidebar(data, TODAY, NO_HOLIDAYS).tags;
    expect(tags.map((t) => [t.name, t.count])).toEqual([
      ["검토 요청", 1],
      ["대기 중", 1],
      ["지운 것만", 0],
      ["회의", 2],
    ]);
    for (const t of tags) {
      const rows = scopeView(data, { kind: "tag", tagId: t.id }, TODAY, NO_HOLIDAYS).groups.flatMap((g) => g.rows);
      expect(t.count).toBe(rows.length);
    }
  });

  it("태그 범위의 입력창은 그 태그를 붙인 기본함 할 일(날짜 없음)을 만든다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-09"), time: null },
        { type: "task.tag", id: "id1", name: "보고" },
      ],
      c,
    );
    const scope: Scope = { kind: "tag", tagId: tagIdOf(base, "보고") };
    expect(scopeView(base, scope, TODAY, NO_HOLIDAYS).quickAdd).toEqual({ creates: "task" });

    const data = apply(base, { type: "quickAdd", scope, title: "월간 보고" }, c);

    expect(outline(data, scope, withTags)).toEqual([["open", ["주간 보고 #보고", "월간 보고 #보고"]]]);
    expect(outline(data, { kind: "inbox" }, withTags)).toEqual([["open", ["주간 보고 #보고", "월간 보고 #보고"]]]);
  });

  it("태그 이름을 바꾸면 붙은 할 일 모두에 반영된다. 빈 이름과 이미 있는 이름은 거부한다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "자료 리뷰", projectId: null, ...day(null), time: null },
        { type: "task.create", title: "계획 리뷰", projectId: null, ...day(null), time: null },
        { type: "task.tag", id: "id1", name: "리뷰" },
        { type: "task.tag", id: "id2", name: "리뷰" },
        { type: "task.tag", id: "id2", name: "대기 중" },
      ],
      c,
    );
    const id = tagIdOf(base, "리뷰");

    const renamed = apply(base, { type: "tag.rename", id, name: " 검토 요청 " }, c);

    expect(outline(renamed, { kind: "inbox" }, withTags)).toEqual([
      ["open", ["자료 리뷰 #검토 요청", "계획 리뷰 #검토 요청 #대기 중"]],
    ]);
    expect(tagNames(renamed)).toEqual(["검토 요청", "대기 중"]);
    expect(() => apply(base, { type: "tag.rename", id, name: "  " }, c)).toThrow(new DomainError("name-required"));
    expect(() => apply(base, { type: "tag.rename", id, name: "대기 중" }, c)).toThrow(new DomainError("tag-exists"));
  });

  it("할 일이 없어도 태그를 만든다. 이름 앞의 #은 떼고, 빈 이름과 이미 있는 이름(대소문자만 달라도)은 거부한다", () => {
    const c = ctx();
    const h = recorded([{ type: "tag.create", name: " #PT " }], c);

    expect(sidebar(h.data, TODAY, NO_HOLIDAYS).tags.map((t) => [t.name, t.count])).toEqual([["PT", 0]]);
    expect(tagNames(undo(h).data)).toEqual([]);
    expect(() => apply(h.data, { type: "tag.create", name: " # " }, c)).toThrow(new DomainError("name-required"));
    expect(() => apply(h.data, { type: "tag.create", name: "#pt" }, c)).toThrow(new DomainError("tag-exists"));
  });

  it("태그 이름의 대소문자만 바꾸는 것은 이미 있는 이름으로 거부하지 않는다", () => {
    const upper = run([
      { type: "task.create", title: "행사", projectId: null, ...day(null), time: null },
      { type: "task.tag", id: "id1", name: "pt" },
    ]);
    expect(tagNames(apply(upper, { type: "tag.rename", id: tagIdOf(upper, "pt"), name: "PT" }, ctx()))).toEqual(["PT"]);
  });

  it("이미 있는 태그와 대소문자만 다른 이름을 붙이면 있는 태그를 쓴다", () => {
    const data = run([
      { type: "task.create", title: "행사", projectId: null, ...day(null), time: null },
      { type: "task.tag", id: "id1", name: "PT" },
      { type: "task.tag", id: "id1", name: "pt" },
    ]);
    expect(outline(data, { kind: "inbox" }, withTags)).toEqual([["open", ["행사 #PT"]]]);
    expect(tagNames(data)).toEqual(["PT"]);
  });

  it("태그를 지우면 할 일에서 떨어지기만 하고 할 일은 남는다. 그 태그 범위는 오늘로 돌아간다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "자료 리뷰", projectId: null, ...day("2026-12-09"), time: null },
        { type: "task.tag", id: "id1", name: "리뷰" },
        { type: "task.tag", id: "id1", name: "대기 중" },
      ],
      c,
    );
    const scope: Scope = { kind: "tag", tagId: tagIdOf(base, "리뷰") };

    const data = apply(base, { type: "tag.delete", id: tagIdOf(base, "리뷰") }, c);

    expect(outline(data, { kind: "today" }, withTags)).toEqual([["ongoing", ["자료 리뷰 #대기 중"]]]);
    expect(tagNames(data)).toEqual(["대기 중"]);
    expect(resolveScope(data, scope)).toEqual({ kind: "today" });
    expect(resolveScope(base, scope)).toEqual(scope);
  });

  it("검색은 업무 이름, 할 일 제목, 메모에 더해 태그 이름도 찾고, 태그 이름을 바꾸면 바뀐 이름으로 찾는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "자료 리뷰", projectId: null, ...day(null), time: null },
        {
          type: "task.create",
          title: "보고서 초안",
          projectId: null,
          ...day(null),
          time: null,
          memo: "대기 목록 정리",
        },
        { type: "task.create", title: "행사", projectId: null, ...day(null), time: null },
        { type: "task.tag", id: "id1", name: "대기 중" },
      ],
      c,
    );
    const titles = (data: Data, q: string) => search(data, q, TODAY, NO_HOLIDAYS).map((r) => r.title);

    expect(titles(base, "대기")).toEqual(["자료 리뷰", "보고서 초안"]);

    const renamed = apply(base, { type: "tag.rename", id: tagIdOf(base, "대기 중"), name: "회신 기다림" }, c);
    expect(titles(renamed, "회신")).toEqual(["자료 리뷰"]);
    expect(titles(renamed, "대기")).toEqual(["보고서 초안"]);
  });

  it("붙이기(새 태그 만들기 포함)·떼기·이름 바꾸기·지우기는 각각 실행 취소 한 단계다", () => {
    const c = ctx();
    const h1 = recorded(
      [
        { type: "task.create", title: "자료 리뷰", projectId: null, ...day(null), time: null },
        { type: "task.tag", id: "id1", name: "리뷰" },
      ],
      c,
    );
    expect(outline(h1.data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰 #리뷰"]]]);

    expect(outline(undo(h1).data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰"]]]);
    expect(tagNames(undo(h1).data)).toEqual([]);

    const id = tagIdOf(h1.data, "리뷰");
    const h2 = record(h1, { type: "tag.rename", id, name: "검토" }, c);
    expect(outline(undo(h2).data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰 #리뷰"]]]);

    const h3 = record(h2, { type: "tag.delete", id }, c);
    expect(outline(h3.data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰"]]]);
    expect(outline(undo(h3).data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰 #검토"]]]);

    const h4 = record(h2, { type: "task.untag", id: "id1", tagId: id }, c);
    expect(outline(undo(h4).data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰 #검토"]]]);

    expect(record(h2, { type: "task.tag", id: "id1", name: "검토" }, c)).toBe(h2);
  });

  it("할 일 상세는 붙은 태그와 고를 수 있는 모든 태그(이름 순)를 준다", () => {
    const data = run([
      { type: "task.create", title: "자료 리뷰", projectId: null, ...day(null), time: null },
      { type: "task.create", title: "행사", projectId: null, ...day(null), time: null },
      { type: "task.tag", id: "id1", name: "회의" },
      { type: "task.tag", id: "id2", name: "대기 중" },
      { type: "task.tag", id: "id1", name: "검토" },
    ]);
    const d = detail(data, { kind: "task", id: "id1" }, TODAY, NO_HOLIDAYS);
    expect(d?.kind === "task" && d.row.tags.map((t) => t.name)).toEqual(["회의", "검토"]);
    expect(d?.kind === "task" && d.tagOptions.map((t) => t.name)).toEqual(["검토", "대기 중", "회의"]);
  });

  it("없는 할 일이나 태그를 가리키면 거부한다", () => {
    const data = run([{ type: "task.create", title: "행사", projectId: null, ...day(null), time: null }]);
    expect(() => apply(data, { type: "task.tag", id: "nope", name: "회의" }, ctx())).toThrow(
      new DomainError("not-found"),
    );
    expect(() => apply(data, { type: "task.tag", id: "id1", name: " " }, ctx())).toThrow(
      new DomainError("name-required"),
    );
    expect(() => apply(data, { type: "tag.rename", id: "nope", name: "회의" }, ctx())).toThrow(
      new DomainError("not-found"),
    );
    expect(() => apply(data, { type: "tag.delete", id: "nope" }, ctx())).toThrow(new DomainError("not-found"));
    expect(() =>
      apply(
        data,
        {
          type: "quickAdd",
          scope: { kind: "tag", tagId: "nope" },
          title: "새 일",
        },
        ctx(),
      ),
    ).toThrow(new DomainError("not-found"));
  });

  it("이름 앞의 #은 떼고 쓴다. 검색은 #을 붙여 찾아도 태그 이름을 찾는다", () => {
    const c = ctx();
    const data = run(
      [
        { type: "task.create", title: "자료 리뷰", projectId: null, ...day(null), time: null },
        { type: "task.create", title: "행사", projectId: null, ...day(null), time: null },
        { type: "task.tag", id: "id1", name: "#회의" },
        { type: "task.tag", id: "id2", name: "회의" },
      ],
      c,
    );
    expect(outline(data, { kind: "inbox" }, withTags)).toEqual([["open", ["자료 리뷰 #회의", "행사 #회의"]]]);
    expect(tagNames(apply(data, { type: "tag.rename", id: tagIdOf(data, "회의"), name: " #검토" }, c))).toEqual([
      "검토",
    ]);
    expect(() => apply(data, { type: "task.tag", id: "id1", name: "#" }, c)).toThrow(new DomainError("name-required"));
    expect(search(data, "#회의", TODAY, NO_HOLIDAYS).map((r) => r.title)).toEqual(["자료 리뷰", "행사"]);
  });
});

describe("반복 할 일", () => {
  const inbox = { kind: "inbox" } as const;
  function startsInTurn(data: Data, completions: number, c: Ctx): string[] {
    const openTask = (d: Data) => {
      const row = scopeView(d, inbox, c.today, NO_HOLIDAYS).groups.find((g) => g.kind === "open")?.rows[0];
      return row?.kind === "task" ? row : undefined;
    };
    const dates = [openTask(data)?.start ?? "없음"];
    for (let i = 0; i < completions; i++) {
      const open = openTask(data);
      if (!open) break;
      data = apply(data, { type: "task.toggle", id: open.id }, c);
      dates.push(openTask(data)?.start ?? "없음");
    }
    return dates;
  }

  it("완료하면 그 할 일은 완료로 남아 진행률과 완료 목록에 세고, 다음 날짜에 제목·메모·시각·우선순위·태그·소속 업무·반복 규칙을 이어받은 새 할 일이 생긴다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "봄 행사", areaId: null, start: null, due: "2027-03-31" },
        {
          type: "task.create",
          title: "주간 보고",
          projectId: "id1",
          ...day("2026-12-07"),
          time: "09:30",
          memo: "지난주 한 일",
        },
        { type: "task.update", id: "id2", patch: { priority: "high" } },
        { type: "task.tag", id: "id2", name: "보고" },
        { type: "task.recur", id: "id2", recurrence: weeklyOnMonday },
      ],
      c,
    );
    expect(repeating(base, { kind: "project", projectId: "id1" })).toEqual([["open", ["주간 보고 2026-12-07 반복"]]]);

    const done = apply(base, { type: "task.toggle", id: "id2" }, c);

    expect(repeating(done, { kind: "project", projectId: "id1" })).toEqual([
      ["open", ["주간 보고 2026-12-14 반복"]],
      ["done", ["주간 보고 2026-12-07"]],
    ]);
    expect(repeating(done, { kind: "completed" })).toEqual([["completedOn", ["주간 보고 2026-12-07"]]]);
    expect(detail(done, { kind: "project", id: "id1" }, TODAY, NO_HOLIDAYS)).toMatchObject({
      row: { progress: { done: 1, total: 2 } },
    });
    const next = scopeView(done, { kind: "project", projectId: "id1" }, TODAY, NO_HOLIDAYS).groups[0].rows[0];
    expect(next).toMatchObject({ time: "09:30", priority: "high", project: { name: "봄 행사" }, recurring: true });
    expect(next.kind === "task" && next.tags.map((t) => t.name)).toEqual(["보고"]);
    const d = detail(done, { kind: "task", id: next.id }, TODAY, NO_HOLIDAYS);
    expect(d?.kind === "task" && d.task.memo).toBe("지난주 한 일");
    expect(
      repeating(apply(done, { type: "task.toggle", id: next.id }, c), { kind: "project", projectId: "id1" }),
    ).toEqual([
      ["open", ["주간 보고 2026-12-21 반복"]],
      ["done", ["주간 보고 2026-12-07", "주간 보고 2026-12-14"]],
    ]);
  });

  it("완료하면 다음 할 일의 메모에서 목록 기호(-·*·+) 뒤의 체크한 상자가 빈 상자가 되고, 완료한 할 일의 메모는 그대로다", () => {
    const c = ctx();
    const memo = [
      "# 출근 체크",
      "- [x] 메일 확인",
      "* [X] 일정 확인",
      "+ [ ] 회의록",
      "  - [x] 안쪽 목록",
      "1. [x] 번호 목록은 그대로",
      "[x] 목록 기호가 없으면 그대로",
      "- 본문의 [x]는 그대로",
    ].join("\n");
    const base = run(
      [
        { type: "task.create", title: "출근 루틴", projectId: null, ...day("2026-12-09"), time: null, memo },
        { type: "task.recur", id: "id1", recurrence: { kind: "daily", interval: 1, until: null } },
      ],
      c,
    );

    const done = apply(base, { type: "task.toggle", id: "id1" }, c);

    const memoOf = (title: string, start: string) =>
      done.tasks.find((t) => t.title === title && t.start === start)?.memo;
    expect(memoOf("출근 루틴", "2026-12-10")).toBe(
      [
        "# 출근 체크",
        "- [ ] 메일 확인",
        "* [ ] 일정 확인",
        "+ [ ] 회의록",
        "  - [ ] 안쪽 목록",
        "1. [x] 번호 목록은 그대로",
        "[x] 목록 기호가 없으면 그대로",
        "- 본문의 [x]는 그대로",
      ].join("\n"),
    );
    expect(memoOf("출근 루틴", "2026-12-09")).toBe(memo);
  });

  it("늦게 완료하면 지난 날짜를 건너뛴다: 매일 반복, 12/7 할 일을 12/10에 완료 → 12/11", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "메일 정리", projectId: null, ...day("2026-12-07"), time: null },
        { type: "task.recur", id: "id1", recurrence: { kind: "daily", interval: 1, until: null } },
      ],
      c,
    );

    const done = apply(base, { type: "task.toggle", id: "id1" }, at(c, "2026-12-10T10:00:00"));

    expect(repeating(done, inbox, "2026-12-10")).toEqual([
      ["open", ["메일 정리 2026-12-11 반복"]],
      ["done", ["메일 정리 2026-12-07"]],
    ]);
  });

  it("일찍 완료하면 지금 시작일 다음 날짜로 간다: 매주 월요일, 12/14 할 일을 12/10(목)에 완료 → 12/21", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
        { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
      ],
      c,
    );

    const done = apply(base, { type: "task.toggle", id: "id1" }, at(c, "2026-12-10T10:00:00"));

    expect(repeating(done, inbox, "2026-12-10")).toEqual([
      ["open", ["주간 보고 2026-12-21 반복"]],
      ["done", ["주간 보고 2026-12-14"]],
    ]);
  });

  it("매월 반복은 처음 시작일의 날짜를 기억하고, 그 날짜가 없는 달은 말일이다: 1/31 → 2/28 → 3/31", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "월말 보고", projectId: null, ...day("2027-01-31"), time: null },
        { type: "task.recur", id: "id1", recurrence: { kind: "monthly", interval: 1, until: null } },
      ],
      c,
    );

    expect(startsInTurn(base, 2, c)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("매년 반복은 처음 시작일의 월·일을 기억한다. 2/29에 시작하면 평년에는 2/28, 윤년에는 2/29다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "생일 챙기기", projectId: null, ...day("2028-02-29"), time: null },
        { type: "task.recur", id: "id1", recurrence: { kind: "yearly", interval: 1, until: null } },
      ],
      c,
    );

    expect(startsInTurn(base, 4, c)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
  });

  it("간격을 정하면 n주마다 반복한다: 2주마다 월·수, 12/7 할 일을 12/9에 완료 → 12/21 → 12/23 → 1/4", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "격주 회의", projectId: null, ...day("2026-12-07"), time: "14:00" },
        { type: "task.recur", id: "id1", recurrence: { kind: "weekly", interval: 2, weekdays: [3, 1], until: null } },
      ],
      c,
    );

    expect(startsInTurn(base, 3, c)).toEqual(["2026-12-07", "2026-12-21", "2026-12-23", "2027-01-04"]);
  });

  it("다음 시작일이 끝나는 날보다 늦으면 새 할 일을 만들지 않고 반복이 끝난다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
        {
          type: "task.recur",
          id: "id1",
          recurrence: { kind: "weekly", interval: 1, weekdays: [1], until: "2026-12-21" },
        },
      ],
      c,
    );

    expect(startsInTurn(base, 2, c)).toEqual(["2026-12-14", "2026-12-21", "없음"]);
  });

  it("완료한 반복 할 일의 체크를 풀면 반복 없는 보통 할 일이 되고, 이미 생긴 다음 할 일은 그대로 남는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-07"), time: null },
        { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
        { type: "task.toggle", id: "id1" },
      ],
      c,
    );

    const unchecked = apply(base, { type: "task.toggle", id: "id1" }, c);

    expect(repeating(unchecked, inbox)).toEqual([["open", ["주간 보고 2026-12-07", "주간 보고 2026-12-14 반복"]]]);
  });

  it("다음 시작일이 업무 마감보다 늦어도 할 일이 생기고 넘긴 날 수가 붙는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-10" },
        { type: "task.create", title: "진행 공유", projectId: "id1", ...day("2026-12-07"), time: null },
        { type: "task.recur", id: "id2", recurrence: weeklyOnMonday },
      ],
      c,
    );

    const done = apply(base, { type: "task.toggle", id: "id2" }, c);

    const open = scopeView(done, { kind: "project", projectId: "id1" }, TODAY, NO_HOLIDAYS).groups[0];
    expect(open.rows).toMatchObject([{ title: "진행 공유", ...day("2026-12-14"), outside: { after: 4 } }]);
  });

  it("완료 체크 하나(완료, 다음 할 일 만들기, 규칙 옮기기)는 실행 취소 한 단계다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-07"), time: null },
        { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
      ],
      c,
    );
    const checked = record(startHistory(base), { type: "task.toggle", id: "id1" }, c);
    expect(repeating(checked.data, inbox)).toEqual([
      ["open", ["주간 보고 2026-12-14 반복"]],
      ["done", ["주간 보고 2026-12-07"]],
    ]);

    expect(repeating(undo(checked).data, inbox)).toEqual([["open", ["주간 보고 2026-12-07 반복"]]]);
    expect(repeating(redo(undo(checked)).data, inbox)).toEqual(repeating(checked.data, inbox));
  });

  it("반복 규칙을 고치면 지금 열린 반복 할 일에 적용되고, 없애면 완료해도 다음 할 일이 생기지 않는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "점검", projectId: null, ...day("2026-12-07"), time: null },
        { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
        { type: "task.toggle", id: "id1" },
      ],
      c,
    );
    const openId = scopeView(base, inbox, TODAY, NO_HOLIDAYS).groups[0].rows[0].id;

    const daily = apply(
      base,
      { type: "task.recur", id: openId, recurrence: { kind: "daily", interval: 3, until: null } },
      c,
    );
    expect(startsInTurn(daily, 1, c)).toEqual(["2026-12-14", "2026-12-17"]);

    const stopped = apply(base, { type: "task.recur", id: openId, recurrence: null }, c);
    expect(repeating(stopped, inbox)).toEqual([
      ["open", ["점검 2026-12-14"]],
      ["done", ["점검 2026-12-07"]],
    ]);
    expect(startsInTurn(stopped, 1, c)).toEqual(["2026-12-14", "없음"]);
  });

  it("완료된 업무 안의 할 일에는 반복 규칙을 정할 수 없다(완료된 업무에는 할 일을 넣을 수 없다)", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
        { type: "task.create", title: "진행 공유", projectId: "id1", ...day("2026-12-14"), time: null },
        { type: "project.complete", id: "id1" },
        { type: "task.toggle", id: "id2" },
      ],
      c,
    );

    expect(() => apply(base, { type: "task.recur", id: "id2", recurrence: weeklyOnMonday }, c)).toThrow(
      new DomainError("project-completed"),
    );
  });

  it("같은 종류로 규칙을 고치면 기억한 날짜를 그대로 쓰고, 종류를 새로 고르면 지금 시작일의 날짜를 기억한다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "월말 보고", projectId: null, ...day("2027-01-31"), time: null },
        { type: "task.recur", id: "id1", recurrence: { kind: "monthly", interval: 1, until: null } },
        { type: "task.toggle", id: "id1" },
      ],
      c,
    );
    const openId = scopeView(base, inbox, TODAY, NO_HOLIDAYS).groups[0].rows[0].id;
    const recur = (data: Data, recurrence: RecurrenceInput) =>
      apply(data, { type: "task.recur", id: openId, recurrence }, c);

    const everyTwo = recur(base, { kind: "monthly", interval: 2, until: null });
    expect(startsInTurn(everyTwo, 2, c)).toEqual(["2027-02-28", "2027-04-30", "2027-06-30"]);

    const reset = recur(recur(base, { kind: "daily", interval: 1, until: null }), {
      kind: "monthly",
      interval: 1,
      until: null,
    });
    expect(startsInTurn(reset, 2, c)).toEqual(["2027-02-28", "2027-03-28", "2027-04-28"]);
  });

  it("업무를 완료하면 반복 할 일도 완료되고 다음 할 일은 생기지 않는다. 업무를 되돌려도 반복은 살아나지 않는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
        { type: "task.create", title: "진행 공유", projectId: "id1", ...day("2026-12-14"), time: null },
        { type: "task.recur", id: "id2", recurrence: weeklyOnMonday },
      ],
      c,
    );
    const project = { kind: "project", projectId: "id1" } as const;

    const completed = apply(base, { type: "project.complete", id: "id1" }, c);
    expect(repeating(completed, project)).toEqual([["done", ["진행 공유 2026-12-14"]]]);

    const reopened = apply(completed, { type: "project.reopen", id: "id1" }, c);
    expect(repeating(reopened, project)).toEqual([["done", ["진행 공유 2026-12-14"]]]);
    expect(repeating(apply(reopened, { type: "task.toggle", id: "id2" }, c), project)).toEqual([
      ["open", ["진행 공유 2026-12-14"]],
    ]);
  });

  it("매주에서 요일을 고르지 않으면 시작일의 요일에 반복한다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "수요 점검", projectId: null, ...day("2026-12-09"), time: null },
        { type: "task.recur", id: "id1", recurrence: { kind: "weekly", interval: 1, until: null } },
      ],
      c,
    );

    expect(startsInTurn(base, 1, c)).toEqual(["2026-12-09", "2026-12-16"]);
  });

  it("시작일 없는 할 일과 완료한 할 일에는 반복 규칙을 정할 수 없고, 반복 할 일의 시작일은 지울 수 없고 다른 날로 옮길 수만 있다", () => {
    const c = ctx();
    const data = run(
      [
        { type: "task.create", title: "날짜 없는 일", projectId: null, ...day(null), time: null },
        { type: "task.create", title: "끝낸 일", projectId: null, ...day("2026-12-08"), time: null },
        { type: "task.toggle", id: "id2" },
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
        { type: "task.recur", id: "id3", recurrence: weeklyOnMonday },
      ],
      c,
    );
    const daily = { kind: "daily", interval: 1, until: null } as const;

    expect(() => apply(data, { type: "task.recur", id: "id1", recurrence: daily }, c)).toThrow(
      new DomainError("recurrence-needs-date"),
    );
    expect(() => apply(data, { type: "task.recur", id: "id2", recurrence: daily }, c)).toThrow(
      new DomainError("task-completed"),
    );
    expect(() => apply(data, { type: "task.update", id: "id3", patch: { ...day(null) } }, c)).toThrow(
      new DomainError("recurrence-needs-date"),
    );
    expect(() => apply(data, { type: "task.recur", id: "nope", recurrence: daily }, c)).toThrow(
      new DomainError("not-found"),
    );
    expect(
      repeating(apply(data, { type: "task.update", id: "id3", patch: { ...day("2026-12-15") } }, c), inbox),
    ).toEqual([
      ["open", ["주간 보고 2026-12-15 반복", "날짜 없는 일 날짜 없음"]],
      ["done", ["끝낸 일 2026-12-08"]],
    ]);
  });

  it("간격은 1~999의 정수, 매주의 요일은 하나 이상(1=월 … 7=일), 끝나는 날은 달력에 있는 날짜여야 한다", () => {
    const c = ctx();
    const data = run([{ type: "task.create", title: "점검", projectId: null, ...day("2026-12-09"), time: null }], c);
    const codeOf = (recurrence: RecurrenceInput) =>
      errorCodeOf(() => apply(data, { type: "task.recur", id: "id1", recurrence }, c));

    expect(codeOf({ kind: "daily", interval: 0, until: null })).toBe("invalid-recurrence");
    expect(codeOf({ kind: "daily", interval: 1.5, until: null })).toBe("invalid-recurrence");
    expect(codeOf({ kind: "monthly", interval: 1000, until: null })).toBe("invalid-recurrence");
    expect(codeOf({ kind: "yearly", interval: 999, until: null })).toBeNull();
    expect(codeOf({ kind: "weekly", interval: 1, weekdays: [], until: null })).toBe("invalid-recurrence");
    expect(codeOf({ kind: "weekly", interval: 1, weekdays: [0], until: null })).toBe("invalid-recurrence");
    expect(codeOf({ kind: "weekly", interval: 1, weekdays: [8], until: null })).toBe("invalid-recurrence");
    expect(codeOf({ kind: "daily", interval: 1, until: "2027-02-31" })).toBe("invalid-date");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 타입이 막는 틀린 반복 종류를 일부러 넣어 apply의 확인을 본다
    expect(codeOf({ kind: "hourly", interval: 1, until: null } as unknown as RecurrenceInput)).toBe(
      "invalid-recurrence",
    );
  });

  describe("체크해 새로 생긴 다음 할 일(상세 패널이 옮겨 갈 곳)", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
        {
          type: "task.recur",
          id: "id1",
          recurrence: { kind: "weekly", interval: 1, weekdays: [1], until: "2026-12-21" },
        },
        { type: "task.create", title: "메일 답장", projectId: null, ...day("2026-12-09"), time: null },
      ],
      c,
    );

    it("반복 할 일을 체크하면 다음 시작일에 생긴 반복 할 일이다", () => {
      const checked = apply(base, { type: "task.toggle", id: "id1" }, c);

      const next = nextTaskOf(base, checked, "id1");

      const d = next === null ? null : detail(checked, { kind: "task", id: next }, TODAY, NO_HOLIDAYS);
      expect(d?.kind === "task" && [d.task.title, d.task.start, d.task.completedAt, d.recurBlockedBy]).toEqual([
        "주간 보고",
        "2026-12-21",
        null,
        null,
      ]);
    });

    it("다음 할 일이 생기지 않으면 없다: 끝나는 날을 넘음, 반복이 없음, 체크를 풂", () => {
      const once = apply(base, { type: "task.toggle", id: "id1" }, c);
      const second = nextTaskOf(base, once, "id1");
      if (second === null) throw new Error("다음 할 일이 생기지 않았다");
      const pastUntil = apply(once, { type: "task.toggle", id: second }, c);
      const mail = taskId(base, "메일 답장");
      const plain = apply(base, { type: "task.toggle", id: mail }, c);
      const unchecked = apply(once, { type: "task.toggle", id: "id1" }, c);

      expect(nextTaskOf(once, pastUntil, second)).toBeNull();
      expect(nextTaskOf(base, plain, mail)).toBeNull();
      expect(nextTaskOf(once, unchecked, "id1")).toBeNull();
    });
  });
});

describe("기간·시각·반복을 한 번에 정하기(task.schedule)", () => {
  const daily: RecurrenceInput = { kind: "daily", interval: 1, until: null };
  const taskOf = (data: Data, id = "id1") => {
    const { start, due, time, recurrence } = data.tasks.find((t) => t.id === id) ?? {};
    return { start, due, time, recurrence };
  };
  const create = (date: string | null, time: string | null = null): Command => ({
    type: "task.create",
    title: "보고",
    projectId: null,
    ...day(date),
    time,
  });

  it("셋을 함께 바꾸고 실행 취소 한 번에 모두 돌아온다", () => {
    const history = recorded([
      create(null),
      { type: "task.schedule", id: "id1", plan: { ...day("2026-12-14"), time: "09:30", recurrence: daily } },
    ]);

    expect(taskOf(history.data)).toEqual({ ...day("2026-12-14"), time: "09:30", recurrence: daily });
    expect(taskOf(undo(history).data)).toEqual({ ...day(null), time: null, recurrence: null });
  });

  it("지우면 기간·시각·반복이 모두 없어진다", () => {
    const data = run([
      create("2026-12-14", "09:30"),
      { type: "task.recur", id: "id1", recurrence: daily },
      { type: "task.schedule", id: "id1", plan: null },
    ]);

    expect(taskOf(data)).toEqual({ ...day(null), time: null, recurrence: null });
  });

  it("새 반복의 기준은 함께 고른 시작일이고, 있던 반복의 기준은 날짜를 옮겨도 그대로다", () => {
    const monthly: RecurrenceInput = { kind: "monthly", interval: 1, until: null };
    const c = ctx();
    const made = run(
      [
        create("2026-12-14"),
        { type: "task.schedule", id: "id1", plan: { ...day("2026-12-31"), time: null, recurrence: monthly } },
      ],
      c,
    );
    expect(taskOf(made).recurrence).toEqual({ ...monthly, monthDay: 31 });

    const { recurrence } = made.tasks[0];
    const moved = apply(
      made,
      { type: "task.schedule", id: "id1", plan: { ...day("2026-12-20"), time: null, recurrence } },
      c,
    );
    expect(taskOf(moved)).toEqual({ ...day("2026-12-20"), time: null, recurrence: { ...monthly, monthDay: 31 } });
  });

  it("매월·매년을 다시 고르면 옛 기준 대신 함께 고른 시작일이 기준이 된다", () => {
    const picked = (kind: "monthly" | "yearly") => {
      const recurrence: RecurrenceInput = { kind, interval: 1, until: null };
      const plan = (date: string): Command => ({
        type: "task.schedule",
        id: "id1",
        plan: { ...day(date), time: null, recurrence },
      });
      return taskOf(run([create("2026-12-14"), plan("2026-12-31"), plan("2027-01-20")])).recurrence;
    };

    expect(picked("monthly")).toEqual({ kind: "monthly", interval: 1, until: null, monthDay: 20 });
    expect(picked("yearly")).toEqual({ kind: "yearly", interval: 1, until: null, month: 1, monthDay: 20 });
  });

  it("있던 매년 반복의 기준도 날짜를 옮겨도 그대로다", () => {
    const c = ctx();
    const yearly: RecurrenceInput = { kind: "yearly", interval: 1, until: null };
    const made = run([create("2026-12-25"), { type: "task.recur", id: "id1", recurrence: yearly }], c);
    const { recurrence } = made.tasks[0];
    const plan = { ...day("2026-12-20"), time: null, recurrence };

    expect(taskOf(apply(made, { type: "task.schedule", id: "id1", plan }, c)).recurrence).toEqual(recurrence);
  });

  it("고른 값이 그대로면 실행 취소 단계가 생기지 않는다", () => {
    const before = recorded([create("2026-12-14", "09:30"), { type: "task.recur", id: "id1", recurrence: daily }]);
    const { recurrence } = before.data.tasks[0];
    const plan = { ...day("2026-12-14"), time: "09:30", recurrence };

    expect(record(before, { type: "task.schedule", id: "id1", plan }, ctx())).toBe(before);
  });

  it("없는 날짜, 잘못된 간격, 완료한 할 일의 반복은 거부하고 아무것도 바꾸지 않는다", () => {
    const c = ctx();
    const data = run([create("2026-12-14"), create("2026-12-14"), { type: "task.toggle", id: "id2" }], c);
    const schedule = (id: string, date: string, recurrence: RecurrenceInput | null) =>
      errorCodeOf(() => apply(data, { type: "task.schedule", id, plan: { ...day(date), time: null, recurrence } }, c));

    expect(schedule("id1", "2026-02-30", null)).toBe("invalid-date");
    expect(schedule("id1", "2026-12-15", { ...daily, interval: 0 })).toBe("invalid-recurrence");
    expect(schedule("id2", "2026-12-15", daily)).toBe("task-completed");
    expect(schedule("id2", "2026-12-15", null)).toBeNull();
    expect(schedule("nope", "2026-12-15", null)).toBe("not-found");
  });
});

describe("휴지통", () => {
  const trashScope = { kind: "trash" } as const;
  function trashed(data: Data) {
    return scopeView(data, trashScope, TODAY, NO_HOLIDAYS).groups.map((g) => [
      g.kind === "deletedOn" ? g.date : g.kind,
      g.rows.map((r) => {
        if (r.kind === "area") return `리스트 ${r.title}`;
        if (r.kind === "project") return `${r.deletedWithArea ? "└ " : ""}업무 ${r.title}`;
        return r.deletedWithProject ? `└ ${r.title}` : r.title;
      }),
    ]);
  }

  const applyAt = (data: Data, c: Ctx, steps: [string, Command][]) =>
    steps.reduce((d, [now, cmd]) => apply(d, cmd, at(c, now)), data);

  it("할 일을 지우면 휴지통으로 가고, 기본함과 오늘 범위에서 빠진다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "task.create", title: "보고서 쓰기", projectId: null, ...day("2026-12-09"), time: null },
        { type: "task.create", title: "메일 답장", projectId: null, ...day(null), time: null },
      ],
      c,
    );

    const deleted = apply(base, { type: "task.delete", id: "id1" }, at(c, "2026-12-09T15:20:00"));

    expect(outline(deleted, { kind: "inbox" })).toEqual([["open", ["메일 답장"]]]);
    expect(outline(deleted, { kind: "today" })).toEqual([]);
    expect(trashed(deleted)).toEqual([["2026-12-09", ["보고서 쓰기"]]]);
  });

  it("업무를 지우면 그때 휴지통 밖에 있던 소속 할 일이 함께 간다. 휴지통은 지운 시각이 최근인 순으로, 업무 아래에 함께 지운 할 일을 묶는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
        { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
        { type: "task.create", title: "명단 확인", projectId: "id1", ...day("2026-12-08"), time: null },
        { type: "task.create", title: "자료 검토", projectId: "id1", ...day(null), time: null },
        { type: "task.toggle", id: "id4" },
        { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
      ],
      c,
    );

    const deleted = applyAt(base, c, [
      ["2026-12-08T17:00:00", { type: "task.delete", id: "id3" }],
      ["2026-12-09T09:00:00", { type: "project.delete", id: "id1" }],
      ["2026-12-09T15:00:00", { type: "task.delete", id: "id5" }],
    ]);

    expect(trashed(deleted)).toEqual([
      ["2026-12-09", ["잡일", "업무 워크숍 준비", "└ 숙소 예약", "└ 자료 검토"]],
      ["2026-12-08", ["명단 확인"]],
    ]);
    expect(sidebar(deleted, TODAY, NO_HOLIDAYS).unclassified).toEqual([]);
    expect(outline(deleted, { kind: "deadlines" })).toEqual([]);
    expect(outline(deleted, { kind: "next7" })).toEqual([]);
  });

  it("휴지통 줄은 복원하면 갈 자리(restoreTo)를 준다: 업무는 리스트나 미분류, 할 일은 휴지통 밖의 원래 업무나 기본함", () => {
    const c = ctx();
    const base = run(
      [
        { type: "area.create", name: "회사" },
        { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
        { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-18" },
        { type: "task.create", title: "숙소 예약", projectId: "id2", ...day(null), time: null },
        { type: "task.create", title: "설문 확인", projectId: "id3", ...day(null), time: null },
        { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
      ],
      c,
    );
    const restoreTo = (data: Data) =>
      scopeView(data, trashScope, TODAY, NO_HOLIDAYS).groups.flatMap((g) =>
        g.rows.map((r) => [r.title, r.kind === "area" ? "원래 자리" : r.restoreTo]),
      );

    const deleted = applyAt(base, c, [
      ["2026-12-09T09:00:00", { type: "task.delete", id: "id5" }],
      ["2026-12-09T10:00:00", { type: "task.delete", id: "id6" }],
      ["2026-12-09T11:00:00", { type: "project.delete", id: "id2" }],
    ]);
    expect(restoreTo(deleted)).toEqual([
      ["워크숍 준비", { kind: "area", id: "id1", name: "회사" }],
      ["숙소 예약", { kind: "inbox" }],
      ["잡일", { kind: "inbox" }],
      ["설문 확인", { kind: "project", id: "id3", name: "설문 조사" }],
    ]);

    const later = applyAt(deleted, c, [
      ["2026-12-09T12:00:00", { type: "project.delete", id: "id3" }],
      ["2026-12-09T12:00:00", { type: "area.delete", id: "id1" }],
    ]);
    expect(restoreTo(later)).toEqual([
      ["회사", "원래 자리"],
      ["설문 조사", { kind: "unclassified" }],
      ["워크숍 준비", { kind: "unclassified" }],
      ["숙소 예약", { kind: "inbox" }],
      ["잡일", { kind: "inbox" }],
      ["설문 확인", { kind: "inbox" }],
    ]);
  });

  it("업무를 복원하면 함께 지운 할 일만 돌아오고, 그 전에 따로 지운 할 일은 휴지통에 남는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "area.create", name: "회사" },
        { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
        { type: "task.create", title: "숙소 예약", projectId: "id2", ...day("2026-12-10"), time: null },
        { type: "task.create", title: "명단 확인", projectId: "id2", ...day("2026-12-08"), time: null },
      ],
      c,
    );
    const deleted = applyAt(base, c, [
      ["2026-12-08T17:00:00", { type: "task.delete", id: "id4" }],
      ["2026-12-09T09:00:00", { type: "project.delete", id: "id2" }],
    ]);
    expect(sidebar(deleted, TODAY, NO_HOLIDAYS).areas[0].projects).toEqual([]);

    const restored = apply(deleted, { type: "project.restore", id: "id2" }, c);

    expect(sidebar(restored, TODAY, NO_HOLIDAYS).areas[0].projects.map((p) => p.name)).toEqual(["워크숍 준비"]);
    expect(outline(restored, { kind: "project", projectId: "id2" })).toEqual([["open", ["숙소 예약"]]]);
    expect(trashed(restored)).toEqual([["2026-12-08", ["명단 확인"]]]);
  });

  it("할 일을 복원하면 원래 업무로 돌아간다. 그 업무가 휴지통에 있으면 기본함으로 가고, 그 뒤 업무를 복원해도 따라가지 않는다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
        { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
        { type: "task.create", title: "명단 확인", projectId: "id1", ...day("2026-12-08"), time: null },
      ],
      c,
    );
    const project = { kind: "project", projectId: "id1" } as const;

    const back = applyAt(base, c, [
      ["2026-12-09T09:00:00", { type: "task.delete", id: "id3" }],
      ["2026-12-09T09:10:00", { type: "task.restore", id: "id3" }],
    ]);
    expect(outline(back, project)).toEqual([["open", ["명단 확인", "숙소 예약"]]]);
    expect(trashed(back)).toEqual([]);

    const deleted = applyAt(base, c, [
      ["2026-12-08T17:00:00", { type: "task.delete", id: "id3" }],
      ["2026-12-09T09:00:00", { type: "project.delete", id: "id1" }],
    ]);
    const restored = applyAt(deleted, c, [
      ["2026-12-09T10:00:00", { type: "task.restore", id: "id3" }],
      ["2026-12-09T10:00:00", { type: "task.restore", id: "id2" }],
    ]);
    expect(outline(restored, { kind: "inbox" })).toEqual([["open", ["명단 확인", "숙소 예약"]]]);
    expect(trashed(restored)).toEqual([["2026-12-09", ["업무 워크숍 준비"]]]);

    const projectBack = apply(restored, { type: "project.restore", id: "id1" }, c);
    expect(outline(projectBack, project)).toEqual([]);
    expect(outline(projectBack, { kind: "inbox" })).toEqual([["open", ["명단 확인", "숙소 예약"]]]);
  });

  it("업무를 복원할 때 그 리스트가 지워졌으면 미분류로 간다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "area.create", name: "회사" },
        { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
        { type: "project.delete", id: "id2" },
        { type: "area.delete", id: "id1" },
      ],
      c,
    );

    const restored = apply(base, { type: "project.restore", id: "id2" }, c);

    expect(sidebar(restored, TODAY, NO_HOLIDAYS).areas).toEqual([]);
    expect(sidebar(restored, TODAY, NO_HOLIDAYS).unclassified.map((p) => p.name)).toEqual(["워크숍 준비"]);
  });

  it("휴지통에 있는 것은 다른 모든 범위, 사이드바 개수, 업무 줄의 진행률, 캘린더, 검색, 상세, 옮길 업무 목록에서 빠진다", () => {
    const c = ctx();
    const base = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-11" },
        { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-20" },
        { type: "task.create", title: "워크숍 회의", projectId: "id1", ...day("2026-12-09"), time: null },
        { type: "task.create", title: "설문 회의", projectId: "id2", ...day("2026-12-08"), time: null },
        { type: "task.create", title: "설문 문서", projectId: "id2", ...day(null), time: null },
        { type: "task.toggle", id: "id5" },
        { type: "task.tag", id: "id3", name: "회의" },
        { type: "task.tag", id: "id4", name: "회의" },
        { type: "task.create", title: "기본함 일", projectId: null, ...day(null), time: null },
      ],
      c,
    );
    expect(sidebar(base, TODAY, NO_HOLIDAYS).counts).toEqual({ today: 2, next7: 2, deadlines: 1, inbox: 1 });

    const data = applyAt(base, c, [
      ["2026-12-09T11:00:00", { type: "project.delete", id: "id1" }],
      ["2026-12-09T11:01:00", { type: "task.delete", id: "id4" }],
      ["2026-12-09T11:02:00", { type: "task.delete", id: "id5" }],
    ]);

    const nav = sidebar(data, TODAY, NO_HOLIDAYS);
    expect(nav.counts).toEqual({ today: 0, next7: 0, deadlines: 0, inbox: 1 });
    expect(nav.unclassified.map((p) => p.name)).toEqual(["설문 조사"]);
    expect(scopeView(data, { kind: "unclassified" }, TODAY, NO_HOLIDAYS).groups.flatMap((g) => g.rows)).toMatchObject([
      { title: "설문 조사", progress: { done: 0, total: 0 } },
    ]);
    expect(nav.tags).toEqual([{ id: "id6", name: "회의", count: 0 }]);
    expect(outline(data, { kind: "today" })).toEqual([]);
    expect(outline(data, { kind: "completed" })).toEqual([]);
    expect(outline(data, { kind: "tag", tagId: "id6" })).toEqual([]);
    expect(outline(data, { kind: "project", projectId: "id2" })).toEqual([]);

    const cal = calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS);
    expect([cal.projects.map((p) => p.name), cal.tasks]).toEqual([["설문 조사"], []]);
    expect(search(data, "회의", TODAY, NO_HOLIDAYS)).toEqual([]);
    expect(search(data, "설문", TODAY, NO_HOLIDAYS).map((r) => r.title)).toEqual(["설문 조사"]);

    expect(detail(data, { kind: "task", id: "id4" }, TODAY, NO_HOLIDAYS)).toBeNull();
    expect(detail(data, { kind: "project", id: "id1" }, TODAY, NO_HOLIDAYS)).toBeNull();
    expect(resolveScope(data, { kind: "project", projectId: "id1" })).toEqual({ kind: "today" });
    const inboxTask = detail(data, { kind: "task", id: "id7" }, TODAY, NO_HOLIDAYS);
    expect(inboxTask?.kind === "task" && inboxTask.projectOptions.map((p) => p.name)).toEqual(["설문 조사"]);
  });

  it("휴지통에 있는 업무에는 할 일을 넣을 수 없고, 휴지통에 있는 항목은 복원 말고는 바꿀 수 없다. 휴지통 범위에는 입력창이 없다", () => {
    const data = run([
      { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
      { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
      { type: "task.create", title: "잡일", projectId: null, ...day("2026-12-10"), time: null },
      { type: "task.create", title: "지운 일", projectId: null, ...day("2026-12-10"), time: null },
      { type: "project.create", name: "설문 조사", areaId: null, start: null, due: "2026-12-20" },
      { type: "project.delete", id: "id1" },
      { type: "task.delete", id: "id4" },
    ]);
    const codeOf = (cmd: Command) => errorCodeOf(() => apply(data, cmd, ctx()));

    expect(codeOf({ type: "task.create", title: "새 일", projectId: "id1", ...day(null), time: null })).toBe(
      "not-found",
    );
    expect(codeOf({ type: "task.update", id: "id3", patch: { projectId: "id1" } })).toBe("not-found");
    expect(codeOf({ type: "quickAdd", scope: { kind: "project", projectId: "id1" }, title: "새 일" })).toBe(
      "not-found",
    );

    expect(codeOf({ type: "task.toggle", id: "id4" })).toBe("not-found");
    expect(codeOf({ type: "task.update", id: "id4", patch: { title: "고친 일" } })).toBe("not-found");
    expect(codeOf({ type: "task.tag", id: "id4", name: "회의" })).toBe("not-found");
    expect(codeOf({ type: "task.recur", id: "id4", recurrence: { kind: "daily", interval: 1, until: null } })).toBe(
      "not-found",
    );
    expect(codeOf({ type: "task.delete", id: "id4" })).toBe("not-found");
    expect(codeOf({ type: "project.update", id: "id1", patch: { name: "고친 업무" } })).toBe("not-found");
    expect(codeOf({ type: "project.complete", id: "id1" })).toBe("not-found");
    expect(codeOf({ type: "project.delete", id: "id1" })).toBe("not-found");

    expect(codeOf({ type: "task.restore", id: "id3" })).toBe("not-found");
    expect(codeOf({ type: "project.restore", id: "id5" })).toBe("not-found");

    expect(scopeView(data, trashScope, TODAY, NO_HOLIDAYS).quickAdd).toBeNull();
    expect(codeOf({ type: "quickAdd", scope: trashScope, title: "새 일" })).toBe("not-allowed");
  });

  describe("반복 할 일", () => {
    it("반복 할 일을 지우면 반복도 멈추고, 복원하면 반복도 돌아온다", () => {
      const c = ctx();
      const deleted = run(
        [
          { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-14"), time: null },
          { type: "task.recur", id: "id1", recurrence: weeklyOnMonday },
          { type: "task.delete", id: "id1" },
        ],
        c,
      );
      expect(repeating(deleted, { kind: "inbox" })).toEqual([]);
      expect(calendar(deleted, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks).toEqual([]);

      const restored = apply(deleted, { type: "task.restore", id: "id1" }, c);

      expect(repeating(restored, { kind: "inbox" })).toEqual([["open", ["주간 보고 2026-12-14 반복"]]]);
      expect(repeating(apply(restored, { type: "task.toggle", id: "id1" }, c), { kind: "inbox" })).toEqual([
        ["open", ["주간 보고 2026-12-21 반복"]],
        ["done", ["주간 보고 2026-12-14"]],
      ]);
    });

    it("업무 완료는 휴지통의 할 일을 건드리지 않는다. 완료된 업무로 복원하면 업무 완료가 했을 대로 완료·반복 없이 돌아오고, 업무를 되돌린 뒤 복원하면 반복도 돌아온다", () => {
      const c = ctx();
      const base = run(
        [
          { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
          { type: "task.create", title: "진행 공유", projectId: "id1", ...day("2026-12-14"), time: null },
          { type: "task.recur", id: "id2", recurrence: weeklyOnMonday },
          { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
          { type: "task.delete", id: "id2" },
          { type: "project.complete", id: "id1" },
        ],
        c,
      );
      const project = { kind: "project", projectId: "id1" } as const;
      expect(repeating(base, project)).toEqual([["done", ["숙소 예약 2026-12-10"]]]);

      const intoCompleted = apply(base, { type: "task.restore", id: "id2" }, at(c, "2026-12-09T15:00:00"));
      expect(repeating(intoCompleted, project)).toEqual([["done", ["진행 공유 2026-12-14", "숙소 예약 2026-12-10"]]]);
      expect(outline(intoCompleted, { kind: "next7" })).toEqual([["done", ["진행 공유", "숙소 예약"]]]);

      const intoReopened = apply(
        apply(base, { type: "project.reopen", id: "id1" }, c),
        { type: "task.restore", id: "id2" },
        c,
      );
      expect(repeating(intoReopened, project)).toEqual([
        ["open", ["진행 공유 2026-12-14 반복"]],
        ["done", ["숙소 예약 2026-12-10"]],
      ]);
    });
  });

  it("삭제와 복원은 각각 실행 취소 한 단계다", () => {
    const c = ctx();
    const loaded = run(
      [
        { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
        { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
      ],
      c,
    );
    const changed = recorded(
      [
        { type: "project.delete", id: "id1" },
        { type: "task.restore", id: "id2" },
      ],
      c,
      loaded,
    );
    expect(outline(changed.data, { kind: "inbox" })).toEqual([["open", ["숙소 예약"]]]);

    const once = undo(changed);
    expect(trashed(once.data)).toEqual([["2026-12-09", ["업무 워크숍 준비", "└ 숙소 예약"]]]);
    const twice = undo(once);
    expect(trashed(twice.data)).toEqual([]);
    expect(outline(twice.data, { kind: "project", projectId: "id1" })).toEqual([["open", ["숙소 예약"]]]);

    expect(outline(redo(redo(twice)).data, { kind: "inbox" })).toEqual([["open", ["숙소 예약"]]]);
  });

  describe("영구 삭제와 휴지통 비우기", () => {
    it("휴지통의 할 일을 영구 삭제하면 휴지통에서도 사라진다. 휴지통 밖의 할 일은 영구 삭제할 수 없다", () => {
      const c = ctx();
      const data = applyAt(
        run(
          [
            { type: "task.create", title: "보고서 쓰기", projectId: null, ...day(null), time: null },
            { type: "task.create", title: "메일 답장", projectId: null, ...day(null), time: null },
            { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
          ],
          c,
        ),
        c,
        [
          ["2026-12-09T09:00:00", { type: "task.delete", id: "id1" }],
          ["2026-12-09T09:10:00", { type: "task.delete", id: "id2" }],
        ],
      );

      const purged = apply(data, { type: "task.purge", id: "id1" }, c);

      expect(trashed(purged)).toEqual([["2026-12-09", ["메일 답장"]]]);
      expect(outline(purged, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
      expect(() => apply(purged, { type: "task.restore", id: "id1" }, c)).toThrow(new DomainError("not-found"));
      expect(() => apply(purged, { type: "task.purge", id: "id3" }, c)).toThrow(new DomainError("not-found"));
    });

    it("업무를 영구 삭제하면 함께 지운 할 일도 영구 삭제된다. 그 전에 따로 지운 할 일은 남고, 복원하면 업무가 없으므로 기본함으로 간다", () => {
      const c = ctx();
      const deleted = applyAt(
        run(
          [
            { type: "area.create", name: "회사" },
            { type: "project.create", name: "워크숍 준비", areaId: "id1", start: null, due: "2026-12-18" },
            { type: "task.create", title: "숙소 예약", projectId: "id2", ...day("2026-12-10"), time: null },
            { type: "task.create", title: "명단 확인", projectId: "id2", ...day("2026-12-08"), time: null },
            { type: "project.create", name: "설문 조사", areaId: "id1", start: null, due: "2026-12-20" },
          ],
          c,
        ),
        c,
        [
          ["2026-12-08T17:00:00", { type: "task.delete", id: "id4" }],
          ["2026-12-09T09:00:00", { type: "project.delete", id: "id2" }],
        ],
      );

      const purged = apply(deleted, { type: "project.purge", id: "id2" }, c);

      expect(trashed(purged)).toEqual([["2026-12-08", ["명단 확인"]]]);
      expect(sidebar(purged, TODAY, NO_HOLIDAYS).areas[0].projects.map((p) => p.name)).toEqual(["설문 조사"]);
      expect(() => apply(purged, { type: "project.restore", id: "id2" }, c)).toThrow(new DomainError("not-found"));
      expect(() => apply(purged, { type: "project.purge", id: "id5" }, c)).toThrow(new DomainError("not-found"));

      const restored = apply(purged, { type: "task.restore", id: "id4" }, c);
      expect(outline(restored, { kind: "inbox" })).toEqual([["open", ["명단 확인"]]]);
      expect(trashed(restored)).toEqual([]);
    });

    it("휴지통을 비우면 휴지통의 모든 업무와 할 일이 영구 삭제되고, 휴지통 밖의 것은 그대로다", () => {
      const c = ctx();
      const deleted = applyAt(
        run(
          [
            { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
            { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
            { type: "task.create", title: "명단 확인", projectId: "id1", ...day("2026-12-08"), time: null },
            { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
            { type: "task.create", title: "메일 답장", projectId: null, ...day(null), time: null },
          ],
          c,
        ),
        c,
        [
          ["2026-12-08T17:00:00", { type: "task.delete", id: "id3" }],
          ["2026-12-09T09:00:00", { type: "project.delete", id: "id1" }],
          ["2026-12-09T09:10:00", { type: "task.delete", id: "id4" }],
        ],
      );
      expect(trashed(deleted)).toEqual([
        ["2026-12-09", ["잡일", "업무 워크숍 준비", "└ 숙소 예약"]],
        ["2026-12-08", ["명단 확인"]],
      ]);

      const emptied = apply(deleted, { type: "trash.empty" }, c);

      expect(trashed(emptied)).toEqual([]);
      expect(outline(emptied, { kind: "inbox" })).toEqual([["open", ["메일 답장"]]]);
      expect(sidebar(emptied, TODAY, NO_HOLIDAYS).unclassified).toEqual([]);
    });

    it("영구 삭제와 휴지통 비우기는 각각 실행 취소 한 단계이고, 실행 취소로 돌아온 업무는 복원할 수 있다", () => {
      const c = ctx();
      const loaded = run(
        [
          { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
          { type: "task.create", title: "숙소 예약", projectId: "id1", ...day("2026-12-10"), time: null },
          { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
          { type: "project.delete", id: "id1" },
          { type: "task.delete", id: "id3" },
        ],
        c,
      );
      const changed = recorded([{ type: "project.purge", id: "id1" }, { type: "trash.empty" }], c, loaded);
      expect(trashed(changed.data)).toEqual([]);

      const once = undo(changed);
      expect(trashed(once.data)).toEqual([["2026-12-09", ["잡일"]]]);
      const twice = undo(once);
      expect(trashed(twice.data)).toEqual([["2026-12-09", ["업무 워크숍 준비", "└ 숙소 예약", "잡일"]]]);
      expect(
        outline(apply(twice.data, { type: "project.restore", id: "id1" }, c), { kind: "project", projectId: "id1" }),
      ).toEqual([["open", ["숙소 예약"]]]);

      expect(trashed(redo(redo(twice)).data)).toEqual([]);
    });
  });

  describe("30일 지난 항목 정리", () => {
    function trashedLongAgo(c: Ctx) {
      return applyAt(
        run(
          [
            { type: "task.create", title: "지난달 메모", projectId: null, ...day(null), time: null },
            { type: "project.create", name: "워크숍 준비", areaId: null, start: null, due: "2026-12-18" },
            { type: "task.create", title: "숙소 예약", projectId: "id2", ...day("2026-12-10"), time: null },
            { type: "task.create", title: "이번 달 메모", projectId: null, ...day(null), time: null },
            { type: "task.create", title: "잡일", projectId: null, ...day(null), time: null },
          ],
          at(c, "2026-11-01T09:00:00"),
        ),
        c,
        [
          ["2026-11-09T18:00:00", { type: "task.delete", id: "id1" }],
          ["2026-11-10T09:00:00", { type: "project.delete", id: "id2" }],
          ["2026-12-01T09:00:00", { type: "task.delete", id: "id4" }],
        ],
      );
    }

    it("지운 지 30일이 다 지난 날 영구 삭제된다. 업무는 함께 지운 할 일과 함께 간다", () => {
      const h = startHistory(trashedLongAgo(ctx()));

      expect(trashed(purgeExpiredTrash(h, "2026-12-09").data)).toEqual([
        ["2026-12-01", ["이번 달 메모"]],
        ["2026-11-10", ["업무 워크숍 준비", "└ 숙소 예약"]],
        ["2026-11-09", ["지난달 메모"]],
      ]);

      const on1210 = purgeExpiredTrash(h, "2026-12-10");
      expect(trashed(on1210.data)).toEqual([
        ["2026-12-01", ["이번 달 메모"]],
        ["2026-11-10", ["업무 워크숍 준비", "└ 숙소 예약"]],
      ]);

      const on1211 = purgeExpiredTrash(on1210, "2026-12-11");
      expect(trashed(on1211.data)).toEqual([["2026-12-01", ["이번 달 메모"]]]);
      expect(outline(on1211.data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
    });

    it("정리할 것이 없으면 이력을 그대로 돌려준다", () => {
      const h = startHistory(trashedLongAgo(ctx()));
      expect(purgeExpiredTrash(h, "2026-12-09")).toBe(h);
    });

    it("정리한 항목은 이력의 사본에서 휴지통 밖에 있어도 다시 실행으로 돌아오지 않는다", () => {
      const c = ctx();
      const undone = undo(
        record(startHistory(trashedLongAgo(c)), { type: "task.restore", id: "id1" }, at(c, "2026-12-09T09:00:00")),
      );

      const purged = purgeExpiredTrash(undone, "2026-12-10");
      expect(outline(purged.data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);

      expect(outline(redo(purged).data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
      expect(trashed(redo(purged).data)).toEqual([
        ["2026-12-01", ["이번 달 메모"]],
        ["2026-11-10", ["업무 워크숍 준비", "└ 숙소 예약"]],
      ]);
    });

    it("정리는 실행 취소 이력에 넣지 않는다. 정리한 뒤 실행 취소·다시 실행해도 정리한 항목은 돌아오지 않는다", () => {
      const c = ctx();
      const later = (now: string): Ctx => ({ ...at(c, now), newId: () => `new-${now}` });
      const restored = record(
        startHistory(trashedLongAgo(c)),
        { type: "project.restore", id: "id2" },
        later("2026-12-09T09:00:00"),
      );
      const changed = record(
        restored,
        { type: "task.create", title: "메일 답장", projectId: null, ...day(null), time: null },
        later("2026-12-09T09:10:00"),
      );
      const undoneOnce = undo(changed);

      const purged = purgeExpiredTrash(undoneOnce, "2026-12-11");
      expect(trashed(purged.data)).toEqual([["2026-12-01", ["이번 달 메모"]]]);

      const redone = redo(purged);
      expect(outline(redone.data, { kind: "inbox" })).toEqual([["open", ["잡일", "메일 답장"]]]);
      expect(trashed(redone.data)).toEqual([["2026-12-01", ["이번 달 메모"]]]);

      const back = undo(undo(redone));
      expect(trashed(back.data)).toEqual([["2026-12-01", ["이번 달 메모"]]]);
      expect(sidebar(back.data, "2026-12-11", NO_HOLIDAYS).unclassified).toEqual([]);
      expect(outline(back.data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
    });

    it("정리로 내용이 같아진 단계는 실행 취소 단계로 남지 않는다", () => {
      const c = ctx();
      const later = at(c, "2026-12-09T09:00:00");
      const changed = recorded(
        [
          { type: "task.create", title: "메일 답장", projectId: null, ...day(null), time: null },
          { type: "task.purge", id: "id1" },
        ],
        { ...later, newId: () => "new1" },
        trashedLongAgo(c),
      );

      const once = undo(purgeExpiredTrash(changed, "2026-12-10"));
      expect(outline(once.data, { kind: "inbox" })).toEqual([["open", ["잡일"]]]);
      expect(trashed(once.data)).toEqual([
        ["2026-12-01", ["이번 달 메모"]],
        ["2026-11-10", ["업무 워크숍 준비", "└ 숙소 예약"]],
      ]);
    });
  });
});

describe("쉬는 날을 뺀 남은 영업일", () => {
  const HOLIDAYS: HolidayList = {
    coveredYears: [2026, 2027],
    holidays: [
      { date: "2026-12-19", name: "토요일 공휴일" },
      { date: "2026-12-25", name: "기독탄신일" },
      { date: "2027-01-01", name: "1월 1일" },
    ],
  };
  const ONLY_2026: HolidayList = { coveredYears: [2026], holidays: [{ date: "2026-12-25", name: "기독탄신일" }] };

  const withDaysOff = (data: Data, added: string[], removed: string[]): Data =>
    [
      ...added.map((date): Command => ({ type: "dayOff.add", date })),
      ...removed.map((date): Command => ({ type: "dayOff.remove", date })),
    ].reduce((d, cmd) => apply(d, cmd, ctx()), data);

  const christmas = () =>
    run([
      { type: "project.create", name: "성탄절 전 마감", areaId: null, start: null, due: "2026-12-24" },
      { type: "project.create", name: "성탄절 마감", areaId: null, start: null, due: "2026-12-25" },
      { type: "project.create", name: "성탄절 뒤 마감", areaId: null, start: null, due: "2026-12-28" },
    ]);
  const businessDays = (data: Data, holidays: HolidayList) =>
    sidebar(data, TODAY, holidays).unclassified.map((p) => [p.name, p.remaining?.businessDays]);

  it("평일에 걸린 공휴일은 빼고, 주말에 걸린 공휴일은 남은 영업일에 영향이 없다", () => {
    const data = christmas();

    expect(businessDays(data, HOLIDAYS)).toEqual([
      ["성탄절 전 마감", 11],
      ["성탄절 마감", 11],
      ["성탄절 뒤 마감", 12],
    ]);
    expect(businessDays(data, NO_HOLIDAYS)).toEqual([
      ["성탄절 전 마감", 11],
      ["성탄절 마감", 12],
      ["성탄절 뒤 마감", 13],
    ]);
  });

  it("남은 영업일을 보여 주는 모든 질의가 같은 쉬는 날을 뺀다", () => {
    const data = run([
      { type: "project.create", name: "성탄절 뒤 마감", areaId: null, start: null, due: "2026-12-28" },
      { type: "task.create", title: "행사", projectId: "id1", ...day(TODAY), time: null },
    ]);
    const expected = { days: 19, label: "D-19", businessDays: 12, state: "normal", noHolidayInfo: false };

    expect(scopeView(data, { kind: "deadlines" }, TODAY, HOLIDAYS).groups[0].rows[0]).toMatchObject({
      remaining: expected,
    });
    expect(scopeView(data, { kind: "today" }, TODAY, HOLIDAYS).groups[0].rows[0]).toMatchObject({
      project: { remaining: expected },
    });
    expect(calendar(data, { hidden: [] }, TODAY, HOLIDAYS).projects[0].remaining).toEqual(expected);
    expect(search(data, "성탄절", TODAY, HOLIDAYS)[0]).toMatchObject({ remaining: expected });
    expect(detail(data, { kind: "project", id: "id1" }, TODAY, HOLIDAYS)).toMatchObject({
      row: { remaining: expected },
    });
  });

  it('목록에 없는 해에 마감이 있으면 주말만 빼고 "공휴일 정보 없음"을 표시한다', () => {
    const data = run([
      { type: "project.create", name: "작년 마감", areaId: null, start: null, due: "2025-12-31" },
      { type: "project.create", name: "올해 마감", areaId: null, start: null, due: "2026-12-31" },
      { type: "project.create", name: "내년 마감", areaId: null, start: null, due: "2027-01-05" },
    ]);

    expect(sidebar(data, TODAY, ONLY_2026).unclassified.map((p) => [p.name, p.remaining])).toMatchObject([
      ["작년 마감", { label: "D+343", businessDays: 0, noHolidayInfo: false }],
      ["올해 마감", { label: "D-22", businessDays: 15, noHolidayInfo: false }],
      ["내년 마감", { label: "D-27", businessDays: 18, noHolidayInfo: true }],
    ]);
    expect(sidebar(data, TODAY, HOLIDAYS).unclassified[2].remaining).toMatchObject({
      businessDays: 17,
      noHolidayInfo: false,
    });
  });

  it("쉬는 날은 공휴일에 직접 더한 날을 합치고 직접 뺀 날을 제외한 것이다", () => {
    const data = withDaysOff(christmas(), ["2026-12-14", "2026-12-15", "2026-12-20"], ["2026-12-25"]);

    expect(businessDays(data, HOLIDAYS)).toEqual([
      ["성탄절 전 마감", 9],
      ["성탄절 마감", 10],
      ["성탄절 뒤 마감", 11],
    ]);
  });

  it("캘린더는 쉬는 날과 공휴일 이름을 날짜별로 준다", () => {
    const data = withDaysOff(emptyData(), ["2026-12-14", "2026-12-16"], ["2026-12-16", "2026-12-25"]);

    expect(calendar(emptyData(), { hidden: [] }, TODAY, HOLIDAYS).days).toEqual([
      { date: "2026-12-19", dayOff: true, holiday: "토요일 공휴일" },
      { date: "2026-12-25", dayOff: true, holiday: "기독탄신일" },
      { date: "2027-01-01", dayOff: true, holiday: "1월 1일" },
    ]);
    expect(calendar(data, { hidden: [] }, TODAY, HOLIDAYS).days).toEqual([
      { date: "2026-12-14", dayOff: true, holiday: null },
      { date: "2026-12-19", dayOff: true, holiday: "토요일 공휴일" },
      { date: "2026-12-25", dayOff: false, holiday: "기독탄신일" },
      { date: "2027-01-01", dayOff: true, holiday: "1월 1일" },
    ]);
  });

  it("같은 날 공휴일이 겹치면 이름을 함께 적고, 남은 영업일에서는 한 번만 뺀다", () => {
    const overlap: HolidayList = {
      coveredYears: [2026],
      holidays: [
        { date: "2026-12-25", name: "기독탄신일" },
        { date: "2026-12-25", name: "겹친 공휴일" },
      ],
    };

    expect(calendar(emptyData(), { hidden: [] }, TODAY, overlap).days).toEqual([
      { date: "2026-12-25", dayOff: true, holiday: "기독탄신일, 겹친 공휴일" },
    ]);
    expect(businessDays(christmas(), overlap)).toEqual([
      ["성탄절 전 마감", 11],
      ["성탄절 마감", 11],
      ["성탄절 뒤 마감", 12],
    ]);
  });
});

describe("설정 화면의 쉬는 날", () => {
  const HOLIDAYS: HolidayList = {
    coveredYears: [2026, 2027],
    holidays: [
      { date: "2026-05-01", name: "노동절" },
      { date: "2026-12-25", name: "기독탄신일" },
      { date: "2027-01-01", name: "1월 1일" },
    ],
  };

  it("연도를 고르면 그 해의 공휴일(이름 포함)과 직접 더하거나 뺀 날이 날짜 순으로 보인다", () => {
    const data = run([
      { type: "dayOff.add", date: "2026-12-31" },
      { type: "dayOff.add", date: "2026-08-14" },
      { type: "dayOff.remove", date: "2026-05-01" },
      { type: "dayOff.add", date: "2027-01-04" },
    ]);

    expect(daysOffYear(data, 2026, HOLIDAYS)).toEqual({
      noHolidayInfo: false,
      days: [
        { date: "2026-05-01", holiday: "노동절", dayOff: false, mark: "removed" },
        { date: "2026-08-14", holiday: null, dayOff: true, mark: "added" },
        { date: "2026-12-25", holiday: "기독탄신일", dayOff: true, mark: null },
        { date: "2026-12-31", holiday: null, dayOff: true, mark: "added" },
      ],
    });
    expect(daysOffYear(data, 2027, HOLIDAYS).days).toEqual([
      { date: "2027-01-01", holiday: "1월 1일", dayOff: true, mark: null },
      { date: "2027-01-04", holiday: null, dayOff: true, mark: "added" },
    ]);
  });

  it('목록에 없는 해는 "공휴일 정보 없음"이고, 직접 더한 날만 보인다', () => {
    const data = run([{ type: "dayOff.add", date: "2028-03-02" }]);

    expect(daysOffYear(data, 2028, HOLIDAYS)).toEqual({
      noHolidayInfo: true,
      days: [{ date: "2028-03-02", holiday: null, dayOff: true, mark: "added" }],
    });
    expect(daysOffYear(emptyData(), 2025, HOLIDAYS)).toEqual({ noHolidayInfo: true, days: [] });
  });

  it("더하고 뺀 것을 취소하면 그 날은 공휴일 목록 그대로가 된다", () => {
    const changed = run([
      { type: "dayOff.add", date: "2026-12-24" },
      { type: "dayOff.remove", date: "2026-12-25" },
    ]);

    const cancelled = (["2026-12-24", "2026-12-25"] as const).reduce(
      (d, date) => apply(d, { type: "dayOff.cancel", date }, ctx()),
      changed,
    );

    expect(daysOffYear(cancelled, 2026, HOLIDAYS).days).toEqual([
      { date: "2026-05-01", holiday: "노동절", dayOff: true, mark: null },
      { date: "2026-12-25", holiday: "기독탄신일", dayOff: true, mark: null },
    ]);
  });

  it("쉬는 날에서 뺀 공휴일을 다시 더하면 쉬는 날로 돌아오고, 이미 그런 날이면 아무것도 바뀌지 않는다", () => {
    const data = run([
      { type: "dayOff.remove", date: "2026-12-25" },
      { type: "dayOff.add", date: "2026-12-25" },
      { type: "dayOff.add", date: "2026-12-24" },
    ]);

    expect(daysOffYear(data, 2026, HOLIDAYS).days).toEqual([
      { date: "2026-05-01", holiday: "노동절", dayOff: true, mark: null },
      { date: "2026-12-24", holiday: null, dayOff: true, mark: "added" },
      { date: "2026-12-25", holiday: "기독탄신일", dayOff: true, mark: null },
    ]);
    expect(
      daysOffYear(apply(data, { type: "dayOff.remove", date: "2026-12-25" }, ctx()), 2026, HOLIDAYS).days[2],
    ).toEqual({
      date: "2026-12-25",
      holiday: "기독탄신일",
      dayOff: false,
      mark: "removed",
    });
    expect(apply(data, { type: "dayOff.add", date: "2026-12-24" }, ctx())).toBe(data);
    expect(apply(data, { type: "dayOff.cancel", date: "2026-12-23" }, ctx())).toBe(data);
  });

  it("직접 더하고 빼는 것은 실행 취소 한 단계다", () => {
    const start = run([{ type: "project.create", name: "연말 행사", areaId: null, start: null, due: "2026-12-31" }]);
    const businessDays = (data: Data) => sidebar(data, TODAY, HOLIDAYS).unclassified[0].remaining?.businessDays;
    const c = ctx();

    const added = record(startHistory(start), { type: "dayOff.add", date: "2026-12-24" }, c);
    const removed = record(added, { type: "dayOff.remove", date: "2026-12-25" }, c);

    expect([businessDays(start), businessDays(added.data), businessDays(removed.data)]).toEqual([15, 14, 15]);
    expect(businessDays(undo(removed).data)).toBe(14);
    expect(businessDays(undo(undo(removed)).data)).toBe(15);
    expect(daysOffYear(undo(undo(removed)).data, 2026, HOLIDAYS).days.map((d) => d.mark)).toEqual([null, null]);
    expect(record(removed, { type: "dayOff.remove", date: "2026-12-25" }, c)).toBe(removed);
  });

  it("달력에 없는 날짜는 거부한다", () => {
    expect(() => run([{ type: "dayOff.add", date: "2026-02-30" }])).toThrow(new DomainError("invalid-date"));
    expect(() => run([{ type: "dayOff.remove", date: "12/25" }])).toThrow(new DomainError("invalid-date"));
  });

  it("불러온 데이터에 더한 날과 뺀 날이 겹쳐 있으면 뺀 쪽이 이긴다", () => {
    const loaded: Data = {
      ...emptyData(),
      daysOff: { added: ["2026-12-16", "2026-12-25"], removed: ["2026-12-16", "2026-12-25", "2026-12-28"] },
    };

    expect(daysOffYear(loaded, 2026, HOLIDAYS).days.slice(1)).toEqual([
      { date: "2026-12-16", holiday: null, dayOff: false, mark: "removed" },
      { date: "2026-12-25", holiday: "기독탄신일", dayOff: false, mark: "removed" },
      { date: "2026-12-28", holiday: null, dayOff: false, mark: "removed" },
    ]);
    expect(calendar(loaded, { hidden: [] }, TODAY, HOLIDAYS).days.filter((d) => d.date.startsWith("2026-12"))).toEqual([
      { date: "2026-12-25", dayOff: false, holiday: "기독탄신일" },
    ]);
  });
});

describe("빠른 추가 문장 해석", () => {
  const FRI = "2026-12-11";
  const SUN = "2026-12-13";
  const TODAY_SCOPE: Scope = { kind: "today" };
  const unread = (title: string) => ({
    creates: "task",
    title,
    ...day(null),
    time: null,
    recurrence: null,
    tags: [],
    matched: [],
  });

  function task(text: string, today = FRI, scope: Scope = TODAY_SCOPE) {
    const parsed = parseQuickAdd(text, scope, today, []);
    if (parsed?.creates !== "task") throw new Error("할 일을 만드는 범위가 아니다");
    const { title, start, due, time, recurrence } = parsed;
    return { title, start, due, time, recurrence };
  }

  it("날짜·시각·반복을 담은 흔한 문장 8개를 읽는다", () => {
    expect(task("내일 회의록 정리")).toEqual({
      title: "회의록 정리",
      ...day("2026-12-12"),
      time: null,
      recurrence: null,
    });
    expect(task("모레 오후 3시 리뷰")).toEqual({
      title: "리뷰",
      ...day("2026-12-13"),
      time: "15:00",
      recurrence: null,
    });
    expect(task("다음 주 월요일 행사")).toEqual({
      title: "행사",
      ...day("2026-12-14"),
      time: null,
      recurrence: null,
    });
    expect(task("12/24 송년회")).toEqual({ title: "송년회", ...day("2026-12-24"), time: null, recurrence: null });
    expect(task("3일 뒤 확인")).toEqual({ title: "확인", ...day("2026-12-14"), time: null, recurrence: null });
    expect(task("금요일까지 보고서")).toEqual({
      title: "보고서",
      start: null,
      due: "2026-12-11",
      time: null,
      recurrence: null,
    });
    expect(task("매주 월요일 주간 보고")).toEqual({
      title: "주간 보고",
      ...day("2026-12-14"),
      time: null,
      recurrence: { kind: "weekly", interval: 1, until: null, weekdays: [1] },
    });
    expect(task("오후 2시 반 팀 모임")).toEqual({
      title: "팀 모임",
      ...day("2026-12-11"),
      time: "14:30",
      recurrence: null,
    });
  });

  it("알아들은 말은 붙은 조사와 함께 제목에서 빠지고, 그 위치를 문장 순서로 준다", () => {
    expect(parseQuickAdd("모레 오후 3시 리뷰", TODAY_SCOPE, FRI, [])?.matched).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 8 },
    ]);
    expect(parseQuickAdd("회의록 내일까지 정리", TODAY_SCOPE, FRI, [])).toMatchObject({
      title: "회의록 정리",
      matched: [{ start: 4, end: 8 }],
    });
    expect(task("내일은 휴가 신청")).toMatchObject({ title: "휴가 신청", ...day("2026-12-12") });
    expect(task("모레는 출장")).toMatchObject({ title: "출장", ...day("2026-12-13") });
    expect(task("12/24부터 휴가")).toMatchObject({ title: "휴가", start: "2026-12-24", due: null });
    expect(task("월요일엔 보고")).toMatchObject({ title: "보고", ...day("2026-12-14") });
    expect(task("월요일에는 보고")).toMatchObject({ title: "보고", ...day("2026-12-14") });
    expect(task("보고서 금요일까지는 제출")).toMatchObject({ title: "보고서 제출", start: null, due: "2026-12-11" });
    expect(task("리뷰 3시에 내일")).toMatchObject({ title: "리뷰", ...day("2026-12-12"), time: "15:00" });
    expect(task("행사 확인 내일!")).toMatchObject({ title: "행사 확인", ...day("2026-12-12") });
  });

  it("알아들은 말 바로 뒤에 붙은 구두점은 말과 함께 제목에서 빠지고, 제목 가운데 문장부호는 그대로다", () => {
    expect(task("회의 내일.")).toMatchObject({ title: "회의", ...day("2026-12-12") });
    expect(task("회의 내일?!")).toMatchObject({ title: "회의", ...day("2026-12-12") });
    expect(task("내일. 회의록 정리")).toMatchObject({ title: "회의록 정리", ...day("2026-12-12") });
    expect(task("회의 내일, 정리")).toMatchObject({ title: "회의 정리", ...day("2026-12-12") });
    expect(task("정말? 리뷰 오후 3시! 꼭.")).toMatchObject({ title: "정말? 리뷰 꼭.", time: "15:00" });
    expect(task("v2.1 검토 내일")).toMatchObject({ title: "v2.1 검토", ...day("2026-12-12") });
    expect(parseQuickAdd("회의 내일.", TODAY_SCOPE, FRI, [])?.matched).toEqual([{ start: 3, end: 5 }]);
    expect(parseQuickAdd("내일!", TODAY_SCOPE, FRI, [])).toMatchObject({ title: "내일!", ...day(null), matched: [] });
  });

  it("말을 빼고 제목 앞뒤에 남은 쉼표는 지우고, 제목 가운데의 쉼표는 그대로 둔다", () => {
    expect(task("내일, 회의록 정리")).toMatchObject({ title: "회의록 정리", ...day("2026-12-12") });
    expect(task("회의록 정리, 내일")).toMatchObject({ title: "회의록 정리", ...day("2026-12-12") });
    expect(task("내일 오후 3시, 리뷰,")).toMatchObject({ title: "리뷰", ...day("2026-12-12"), time: "15:00" });
    expect(task("회의록, 내일 정리")).toMatchObject({ title: "회의록, 정리", ...day("2026-12-12") });
    expect(task("기획, 자료 리뷰 금요일")).toMatchObject({ title: "기획, 자료 리뷰", ...day("2026-12-11") });
    expect(parseQuickAdd("내일, 회의록 정리", TODAY_SCOPE, FRI, [])?.matched).toEqual([{ start: 0, end: 2 }]);
  });

  it("달력에 없는 날짜와 시각은 읽지 않는다", () => {
    for (const title of [
      "2/30 정리",
      "13/1 정리",
      "0월 5일 정리",
      "매월 32일 보고",
      "매월 0일 보고",
      "25시 정리",
      "오후 13시 정리",
      "3시 60분 정리",
      "24:00 정리",
      "오후 13:00 정리",
      "오전 0:30 정리",
    ]) {
      expect(task(title)).toEqual({ title, ...day(null), time: null, recurrence: null });
    }
  });

  it("날짜로 읽을 말이 없으면 쓴 글자 그대로가 제목이다(v2와 같다)", () => {
    const title = " 회의록  정리 ";
    expect(parseQuickAdd(title, TODAY_SCOPE, FRI, [])).toEqual(unread(title));
  });

  it("날짜처럼 보여도 단어의 일부면 읽지 않는다", () => {
    const titles = [
      "일정 공유",
      "주간 보고서 작성",
      "월간 회의 준비",
      "3시간짜리 교육 듣기",
      "1/4분기 계획 정리",
      "v2.1 검토",
      "오늘의 메뉴 정하기",
      "1일 1운동",
      "다음 주 일정 정리",
      "12.24 송년회",
    ];
    for (const title of titles) {
      expect(parseQuickAdd(title, TODAY_SCOPE, FRI, [])).toEqual(unread(title));
    }
  });

  it("숫자/숫자는 제목의 일부여도 날짜로 읽는다(가려낼 수 없는 오탐)", () => {
    expect(task("2/3 진행 작업 마무리")).toMatchObject({ title: "진행 작업 마무리", ...day("2027-02-03") });
  });

  describe("애매한 말의 규칙", () => {
    const dateOf = (text: string, today: string) => task(text, today).start;

    it("1. 요일만 쓰면 오늘을 포함해 처음 오는 그 요일이다", () => {
      expect(dateOf("금요일 보고", FRI)).toBe("2026-12-11");
      expect(dateOf("토요일 보고", FRI)).toBe("2026-12-12");
      expect(dateOf("목요일 보고", FRI)).toBe("2026-12-17");
      expect(dateOf("일요일 보고", SUN)).toBe("2026-12-13");
      expect(dateOf("금요일 보고", SUN)).toBe("2026-12-18");
    });

    it("2. 이번 주·다음 주·다다음 주는 월요일에 시작하는 달력 주다", () => {
      expect(dateOf("다음 주 월요일 행사", SUN)).toBe("2026-12-14");
      expect(dateOf("이번 주 월요일 행사", SUN)).toBe("2026-12-07");
      expect(dateOf("다다음 주 월요일 행사", SUN)).toBe("2026-12-21");
      expect(dateOf("이번주 일요일 행사", FRI)).toBe("2026-12-13");
      expect(dateOf("다음주 금요일 행사", FRI)).toBe("2026-12-18");
    });

    it("3. 오전·오후 없이 쓴 1~6시는 오후, 7~11시는 오전, 12시는 낮 12시다", () => {
      const time = (text: string) => task(text).time;
      expect(time("1시 미팅")).toBe("13:00");
      expect(time("2시 미팅")).toBe("14:00");
      expect(time("6시 미팅")).toBe("18:00");
      expect(time("7시 미팅")).toBe("07:00");
      expect(time("11시 미팅")).toBe("11:00");
      expect(time("12시 미팅")).toBe("12:00");
      expect(time("3시 반 팀 모임")).toBe("15:30");
      expect(time("2시 15분 통화")).toBe("14:15");
      expect(time("오전 2시 알람 확인")).toBe("02:00");
      expect(time("오후 9시 행사")).toBe("21:00");
      expect(time("오후 12시 점심")).toBe("12:00");
      expect(time("오전 12시 알람")).toBe("00:00");
      expect(time("15시 회의")).toBe("15:00");
      expect(time("14:30 팀 모임")).toBe("14:30");
      expect(time("9:05 팀 모임")).toBe("09:05");
    });

    it("HH:MM 앞에 오전·오후를 쓰면 H시처럼 1~12시만 받아 함께 읽는다", () => {
      expect(task("오후 3:30 회의")).toEqual({ title: "회의", ...day(FRI), time: "15:30", recurrence: null });
      expect(task("오전 9:05 팀 모임").time).toBe("09:05");
      expect(task("오후 12:30 점심").time).toBe("12:30");
      expect(task("오전 12:10 알람").time).toBe("00:10");
      expect(task("내일 오후3:30 리뷰")).toMatchObject({ title: "리뷰", ...day("2026-12-12"), time: "15:30" });
    });

    it("4. 연도 없이 쓴 날짜가 오늘보다 앞이면 내년이다", () => {
      expect(dateOf("12/24 송년회", FRI)).toBe("2026-12-24");
      expect(dateOf("12월 24일 송년회", FRI)).toBe("2026-12-24");
      expect(dateOf("12/11 송년회", FRI)).toBe("2026-12-11");
      expect(dateOf("12/10 송년회", FRI)).toBe("2027-12-10");
      expect(dateOf("1월 5일 시무식", FRI)).toBe("2027-01-05");
      expect(dateOf("3월1일 휴무 확인", FRI)).toBe("2027-03-01");
    });

    it("5. 문장 속 날짜가 범위의 기본 날짜보다 앞선다", () => {
      expect(task("모레 리뷰", FRI, { kind: "today" }).start).toBe("2026-12-13");
      expect(task("모레 리뷰", FRI, { kind: "next7" }).start).toBe("2026-12-13");
      expect(task("리뷰", FRI, { kind: "today" }).start).toBeNull();
    });

    it("6. 시각만 있으면 범위의 기본 날짜이고, 기본 날짜가 없는 범위에서는 오늘이다. 지난 시각도 내일로 넘기지 않는다", () => {
      const scopes: Scope[] = [
        { kind: "today" },
        { kind: "next7" },
        { kind: "inbox" },
        { kind: "project", projectId: "p1" },
        { kind: "tag", tagId: "t1" },
      ];
      for (const scope of scopes) {
        expect(task("오후 2시 반 팀 모임", SUN, scope)).toEqual({
          title: "팀 모임",
          ...day(SUN),
          time: "14:30",
          recurrence: null,
        });
        expect(task("7:00 운동", SUN, scope)).toMatchObject({ ...day(SUN), time: "07:00" });
      }
    });
  });

  describe("반복과 첫 시작일", () => {
    const first = (text: string, today = FRI) => {
      const { start, due, recurrence } = task(text, today);
      return { start, due, recurrence };
    };
    const daily = { kind: "daily", interval: 1, until: null };
    const weekly = (...weekdays: number[]) => ({ kind: "weekly", interval: 1, until: null, weekdays });
    const monthly = (monthDay: number) => ({ kind: "monthly", interval: 1, until: null, monthDay });

    it("매일은 오늘부터다", () => {
      expect(task("매일 운동")).toEqual({ title: "운동", ...day(FRI), time: null, recurrence: daily });
      expect(task("매일 오전 9시 팀 모임")).toEqual({
        title: "팀 모임",
        ...day(FRI),
        time: "09:00",
        recurrence: daily,
      });
    });

    it("매주는 오늘을 포함해 처음 오는 그 요일부터다. 요일은 쉼표나 공백으로 여러 개 쓴다", () => {
      expect(first("매주 금요일 마무리")).toEqual({ ...day("2026-12-11"), recurrence: weekly(5) });
      expect(first("매주 금요일 마무리", SUN)).toEqual({ ...day("2026-12-18"), recurrence: weekly(5) });
      expect(first("매주 화, 목 운동")).toEqual({ ...day("2026-12-15"), recurrence: weekly(2, 4) });
      expect(first("매주 금, 월 운동", SUN)).toEqual({ ...day("2026-12-14"), recurrence: weekly(1, 5) });
      expect(first("매주 월요일, 수요일 운동", SUN)).toEqual({ ...day("2026-12-14"), recurrence: weekly(1, 3) });
      expect(first("매주 월 수 금 운동", SUN)).toEqual({ ...day("2026-12-14"), recurrence: weekly(1, 3, 5) });
      expect(task("매주 월, 수 운동").title).toBe("운동");
      expect(first("매주 월수금 운동", SUN)).toEqual({ ...day("2026-12-14"), recurrence: weekly(1, 3, 5) });
      expect(first("매주 월요일 수요일 운동", SUN)).toEqual({ ...day("2026-12-14"), recurrence: weekly(1, 3) });
    });

    it('앞 요일에 "요일"이 붙었으면 공백만 띄운 다음 홑글자는 요일로 읽지 않고 제목에 남긴다', () => {
      expect(task("매주 월요일 일 정리")).toEqual({
        title: "일 정리",
        ...day("2026-12-14"),
        time: null,
        recurrence: weekly(1),
      });
      expect(task("매주 월, 수요일 금 반지 찾기", SUN)).toEqual({
        title: "금 반지 찾기",
        ...day("2026-12-14"),
        time: null,
        recurrence: weekly(1, 3),
      });
      expect(first("매주 월요일, 일 운동", SUN)).toEqual({ ...day("2026-12-13"), recurrence: weekly(1, 7) });
    });

    it("매월·매달 D일은 오늘을 포함해 처음 오는 D일부터이고, 그 날짜가 없는 달은 말일이다", () => {
      expect(first("매월 25일 보고")).toEqual({ ...day("2026-12-25"), recurrence: monthly(25) });
      expect(first("매월 11일 보고")).toEqual({ ...day("2026-12-11"), recurrence: monthly(11) });
      expect(first("매달 5일 보고")).toEqual({ ...day("2027-01-05"), recurrence: monthly(5) });
      expect(first("매월 31일 보고", "2026-11-10")).toEqual({ ...day("2026-11-30"), recurrence: monthly(31) });
      expect(first("매월 30일 보고", "2027-02-10")).toEqual({ ...day("2027-02-28"), recurrence: monthly(30) });
    });

    it("같은 문장에 날짜 말이 있으면 그 날이 첫 시작일이다", () => {
      expect(first("내일부터 매일 운동")).toEqual({ ...day("2026-12-12"), recurrence: daily });
      expect(first("매주 금요일 마무리 12/16부터")).toEqual({ ...day("2026-12-16"), recurrence: weekly(5) });
      expect(first("12/14 매월 25일 보고")).toEqual({ ...day("2026-12-14"), recurrence: monthly(25) });
    });
  });

  it("같은 종류의 말이 두 번 나오면 처음 것만 읽고 나머지는 제목에 남긴다", () => {
    expect(task("내일 회의 금요일 발표")).toEqual({
      title: "회의 금요일 발표",
      ...day("2026-12-12"),
      time: null,
      recurrence: null,
    });
    expect(task("오후 3시 회의 5시 정리")).toEqual({
      title: "회의 5시 정리",
      ...day(FRI),
      time: "15:00",
      recurrence: null,
    });
    expect(task("매일 매주 월요일 점검")).toEqual({
      title: "매주 월요일 점검",
      ...day(FRI),
      time: null,
      recurrence: { kind: "daily", interval: 1, until: null },
    });
  });

  it("알아들은 말을 빼니 제목이 비면 날짜로 읽지 않고 쓴 글자 전체가 제목이다", () => {
    for (const title of ["내일", "금요일까지", "매일", "오늘 오후 3시", " 매주 월, 수 ", "내일,", "오늘, 3시"]) {
      expect(parseQuickAdd(title, TODAY_SCOPE, FRI, [])).toEqual(unread(title));
    }
  });

  describe("이미 있는 태그의 이름과 맞는 #태그", () => {
    const TAGS = ["회의", "대기", "대기 중", "VIP", "C++", "a.b", "이번 주 금요일"].map((name) => ({ id: name, name }));
    const read = (text: string, scope: Scope = TODAY_SCOPE) => parseQuickAdd(text, scope, FRI, TAGS);
    const tagged = (text: string) => {
      const parsed = read(text);
      return parsed?.creates === "task" ? [parsed.title, ...parsed.tags.map((t) => t.name)] : null;
    };

    it("제목에서 빠지고 붙을 태그가 된다. 없는 태그와 이슈 번호는 제목에 남는다", () => {
      expect(tagged("내일 견적서 #회의")).toEqual(["견적서", "회의"]);
      expect(tagged("#대기 중 견적서 확인")).toEqual(["견적서 확인", "대기 중"]);
      for (const title of ["#119 확인", "견적서 #없는태그"]) expect(read(title)).toEqual(unread(title));
    });

    it("날짜·시각·반복과 함께 읽고, 알아들은 자리를 문장 순서로 준다", () => {
      expect(read("내일 #회의 견적서 오후 3시")).toEqual({
        creates: "task",
        title: "견적서",
        ...day("2026-12-12"),
        time: "15:00",
        recurrence: null,
        tags: [{ id: "회의", name: "회의" }],
        matched: [
          { start: 0, end: 2 },
          { start: 3, end: 6 },
          { start: 11, end: 16 },
        ],
      });
    });

    it("적은 순서대로 붙고, 같은 태그를 두 번 적어도 한 번만 붙는다", () => {
      expect(tagged("#대기 중 견적서 #회의 #대기 중")).toEqual(["견적서", "대기 중", "회의"]);
    });

    it("대소문자를 구분하지 않고, 이름에 든 기호를 글자 그대로 견준다", () => {
      expect(tagged("#vip 응대")).toEqual(["응대", "VIP"]);
      expect(tagged("#c++ 공부")).toEqual(["공부", "C++"]);
      expect(tagged("#axb 정리")).toEqual(["#axb 정리"]);
    });

    it("여러 이름과 맞으면 가장 긴 이름이다. 이름 뒤에 글자가 더 있으면 맞지 않는다", () => {
      expect(tagged("#대기 중 확인")).toEqual(["확인", "대기 중"]);
      expect(tagged("#대기 중단 확인")).toEqual(["중단 확인", "대기"]);
      expect(tagged("#회의록 정리")).toEqual(["#회의록 정리"]);
      expect(tagged("#회의에 참석")).toEqual(["#회의에 참석"]);
    });

    it("이름 뒤의 점에 글자가 붙어 있으면 다른 이름이라 제목에 그대로 남는다", () => {
      for (const title of ["#VIP.2 응대", "#a.b.c 정리", "보고서 #회의.txt 검토"])
        expect(read(title)).toEqual(unread(title));
      expect(tagged("견적서 #회의.")).toEqual(["견적서", "회의"]);
      expect(tagged("#회의... 견적서")).toEqual(["견적서", "회의"]);
    });

    it("#은 글의 처음이나 띄어쓰기 뒤에 있어야 한다", () => {
      expect(tagged("견적서#회의")).toEqual(["견적서#회의"]);
      expect(tagged("##회의 정리")).toEqual(["##회의 정리"]);
    });

    it("이름 바로 뒤의 구두점은 날짜와 같이 제목에서 빠진다", () => {
      expect(tagged("견적서 #회의, 확인")).toEqual(["견적서 확인", "회의"]);
      expect(tagged("견적서 #회의!")).toEqual(["견적서", "회의"]);
    });

    it("태그로 읽은 글자 안의 날짜 말은 날짜로 읽지 않는다", () => {
      expect(read("#이번 주 금요일 보고")).toMatchObject({
        title: "보고",
        ...day(null),
        tags: [{ name: "이번 주 금요일" }],
      });
      expect(read("#이번 주 월요일 보고")).toMatchObject({ title: "#이번 주 보고", ...day("2026-12-14"), tags: [] });
    });

    it("태그를 빼니 제목이 비면 태그로 읽지 않고 쓴 글자 전체가 제목이다", () => {
      for (const title of ["#회의", "내일 #회의", "#회의 #대기 중"]) expect(read(title)).toEqual(unread(title));
    });

    it("업무를 만드는 범위에서는 이름에 그대로 남는다", () => {
      expect(read("금요일까지 기획서 #회의", { kind: "area", areaId: "a1" })).toEqual({
        creates: "project",
        title: "기획서 #회의",
        start: null,
        due: FRI,
        matched: [{ start: 0, end: 5 }],
      });
      expect(read("보고 #이번 주 금요일", { kind: "area", areaId: "a1" })).toMatchObject({
        title: "보고 #이번 주 금요일",
        due: null,
      });
    });
  });

  describe("업무를 만드는 범위", () => {
    const AREA: Scope = { kind: "area", areaId: "a1" };
    const project = (text: string, scope: Scope = AREA) => parseQuickAdd(text, scope, TODAY, []);

    it("날짜 말을 마감으로 읽는다", () => {
      expect(project("금요일까지 기획서")).toEqual({
        creates: "project",
        title: "기획서",
        start: null,
        due: "2026-12-11",
        matched: [{ start: 0, end: 5 }],
      });
      expect(project("12/24 송년회 준비", { kind: "deadlines" })).toMatchObject({
        title: "송년회 준비",
        due: "2026-12-24",
      });
      expect(project("행사 다음 주 월요일까지", { kind: "unclassified" })).toMatchObject({
        title: "행사",
        due: "2026-12-14",
      });
    });

    it("시각과 반복을 뜻하는 말은 읽지 않고 이름에 남긴다", () => {
      expect(project("내일 오후 3시 리뷰")).toEqual({
        creates: "project",
        title: "오후 3시 리뷰",
        start: null,
        due: "2026-12-10",
        matched: [{ start: 0, end: 2 }],
      });
      expect(project("매주 월요일 주간 보고")).toEqual({
        creates: "project",
        title: "매주 월요일 주간 보고",
        start: null,
        due: null,
        matched: [],
      });
      expect(project("매일 14:30 점검")).toEqual({
        creates: "project",
        title: "매일 14:30 점검",
        start: null,
        due: null,
        matched: [],
      });
    });

    it("말을 빼니 이름이 비면 마감으로 읽지 않는다", () => {
      expect(project("금요일까지")).toEqual({ creates: "project", title: "금요일까지", ...day(null), matched: [] });
    });
  });

  it("입력창이 없는 범위(완료·휴지통)에서는 해석하지 않는다", () => {
    expect(parseQuickAdd("내일 회의록 정리", { kind: "completed" }, FRI, [])).toBeNull();
    expect(parseQuickAdd("내일 회의록 정리", { kind: "trash" }, FRI, [])).toBeNull();
  });
});

describe("날짜·시각 함수", () => {
  it("addISOMonths는 같은 날짜가 없는 달이면 말일로 간다", () => {
    expect(addISOMonths("2026-12-13", 1)).toBe("2027-01-13");
    expect(addISOMonths("2027-01-31", 1)).toBe("2027-02-28");
  });

  it("날짜는 달력에 있는 yyyy-MM-dd만, 시각은 00:00~23:59의 HH:mm만 받는다", () => {
    for (const v of ["2026-12-09", "2028-02-29", "2027-01-31"]) expect(isISODate(v), v).toBe(true);
    for (const v of [
      "2026-02-29",
      "2026-02-30",
      "2026-13-01",
      "2026/12/09",
      "2026-12-9",
      "2026-12-09T10:00:00",
      20261209,
      null,
    ]) {
      expect(isISODate(v), String(v)).toBe(false);
    }
    for (const v of ["00:00", "09:30", "23:59"]) expect(isTime(v), v).toBe(true);
    for (const v of ["24:00", "9:30", "14:00:00", "12:60", 930, null]) expect(isTime(v), String(v)).toBe(false);
  });

  it("주말과 날짜의 연·월·일", () => {
    expect(["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"].map(isWeekend)).toEqual([false, true, true, false]);
    expect(dateParts("2027-01-05")).toEqual({ year: 2027, month: 1, day: 5 });
  });

  it("파일 이름에 붙이는 시각은 로컬 시각을 yyyyMMdd-HHmmss로 붙여 쓴다", () => {
    expect(
      [new Date(2026, 11, 9, 12, 34, 56), new Date(2027, 0, 5, 0, 0, 0), new Date(2026, 11, 31, 23, 59, 59)].map(
        toCompactLocalDateTime,
      ),
    ).toEqual(["20261209-123456", "20270105-000000", "20261231-235959"]);
  });

  it("요일 번호는 1=월 … 7=일이고, 요일을 고르지 않은 매주 반복은 시작일의 이 번호로 반복한다", () => {
    const dates = ["2026-12-14", "2026-12-16", "2026-12-20", "2027-01-01"];
    const weeklyOn = (date: string) => {
      const data = run([
        { type: "task.create", title: "점검", projectId: null, ...day(date), time: null },
        { type: "task.recur", id: "id1", recurrence: { kind: "weekly", interval: 1, until: null } },
      ]);
      const result = detail(data, { kind: "task", id: "id1" }, TODAY, NO_HOLIDAYS);
      return result?.kind === "task" && result.task.recurrence?.kind === "weekly"
        ? result.task.recurrence.weekdays
        : [];
    };

    expect(dates.map(weekdayOf)).toEqual([1, 3, 7, 5]);
    expect(dates.map(weeklyOn)).toEqual([[1], [3], [7], [5]]);
  });

  it("두 날짜 사이의 날수는 해를 넘겨도 달력의 날수이고, 업무의 남은 기간(D-n)과 같다", () => {
    const data = run([{ type: "project.create", name: "연말 정리", areaId: null, start: null, due: "2027-01-02" }]);
    const result = detail(data, { kind: "project", id: "id1" }, TODAY, NO_HOLIDAYS);

    expect(daysBetween(TODAY, "2027-01-02")).toBe(24);
    expect(daysBetween("2027-01-02", TODAY)).toBe(-24);
    expect(daysBetween(TODAY, TODAY)).toBe(0);
    expect(result?.kind === "project" && result.row.remaining).toMatchObject({ days: 24, label: "D-24" });
  });
});

describe("기간 규칙(리스트·업무·할 일의 명령과 타임라인 끌기 미리보기가 함께 쓴다)", () => {
  it("통째로 옮기면 있는 날짜만 같은 날수만큼 옮긴다", () => {
    expect(movedPeriod({ start: "2026-12-21", due: "2026-12-31" }, 3)).toEqual({
      start: "2026-12-24",
      due: "2027-01-03",
    });
    expect(movedPeriod({ start: null, due: "2026-12-11" }, -2)).toEqual({ start: null, due: "2026-12-09" });
    expect(movedPeriod({ start: "2026-12-11", due: null }, 1)).toEqual({ start: "2026-12-12", due: null });
    expect(movedPeriod(day(null), 5)).toEqual(day(null));
  });

  it("규칙에 맞지 않는 이유는 달력에 없는 날짜와 시작일이 마감보다 늦은 것뿐이다. 날짜는 하나만 있어도, 없어도 된다", () => {
    const problem = (start: string | null, due: string | null) => periodProblem({ start, due });
    expect(problem("2026-12-14", "2026-12-16")).toBeNull();
    expect(problem("2026-12-16", "2026-12-16")).toBeNull();
    expect(problem(null, "2026-12-16")).toBeNull();
    expect(problem("2026-12-16", null)).toBeNull();
    expect(problem(null, null)).toBeNull();
    expect(problem("2026-12-18", "2026-12-16")).toBe("start-after-due");
    expect(problem("2026-02-30", "2026-03-01")).toBe("invalid-date");
    expect(problem(null, "")).toBe("invalid-date");
  });

  it("위 단계를 벗어난 날 수는 앞과 뒤를 따로 세고, 위 단계에 없는 날짜 쪽은 벗어나지 않은 것이다", () => {
    const parent = { start: "2026-12-10", due: "2026-12-18" };
    expect(outsideOf({ start: "2026-12-08", due: "2026-12-22" }, parent)).toEqual({ before: 2, after: 4 });
    expect(outsideOf({ start: "2026-12-10", due: "2026-12-18" }, parent)).toEqual({ before: 0, after: 0 });
    expect(outsideOf({ start: null, due: "2026-12-20" }, parent)).toEqual({ before: 0, after: 2 });
    expect(outsideOf({ start: "2026-12-20", due: null }, parent)).toEqual({ before: 0, after: 2 });
    expect(outsideOf({ start: "2026-12-01", due: "2026-12-30" }, { start: null, due: "2026-12-18" })).toEqual({
      before: 0,
      after: 12,
    });
    expect(outsideOf(day("2026-12-30"), day(null))).toEqual({ before: 0, after: 0 });
    expect(outsideOf(day(null), parent)).toEqual({ before: 0, after: 0 });
    expect(outsideOf(day("2026-12-30"), undefined)).toEqual({ before: 0, after: 0 });
  });
});

describe("메뉴 막대 아이콘의 체크(task.toggle의 done)", () => {
  const COMMANDS: Command[] = [
    { type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" },
    { type: "task.create", title: "주간 보고", projectId: null, ...day("2026-12-07"), time: null },
    { type: "task.recur", id: "id2", recurrence: weeklyOnMonday },
  ];

  it("done을 주면 그 상태로 맞춘다. 이미 그 상태면 데이터를 그대로 돌려주고 실행 취소 단계로 남지 않는다", () => {
    const c = ctx();
    const data = run(COMMANDS, c);
    const checked = apply(data, { type: "task.toggle", id: "id1", done: true }, c);
    expect(checked.tasks.find((t) => t.id === "id1")?.completedAt).toBe("2026-12-09T10:00:00");

    expect(apply(checked, { type: "task.toggle", id: "id1", done: true }, c)).toBe(checked);
    expect(apply(data, { type: "task.toggle", id: "id1", done: false }, c)).toBe(data);
    const history = record(startHistory(data), { type: "task.toggle", id: "id1", done: true }, c);
    expect(record(history, { type: "task.toggle", id: "id1", done: true }, c)).toBe(history);
    expect(undo(history).data).toBe(data);

    expect(
      apply(checked, { type: "task.toggle", id: "id1", done: false }, c).tasks.find((t) => t.id === "id1")?.completedAt,
    ).toBeNull();
  });

  it("반복 할 일에 done: true는 지금의 체크와 같다: 완료하고 다음 할 일을 만든다", () => {
    const withDone = ctx();
    const plain = ctx();
    const a = apply(run(COMMANDS, withDone), { type: "task.toggle", id: "id2", done: true }, withDone);
    const b = apply(run(COMMANDS, plain), { type: "task.toggle", id: "id2" }, plain);
    expect(a).toEqual(b);
    expect(
      a.tasks
        .filter((t) => t.title === "주간 보고")
        .map((t) => [t.start, t.completedAt !== null, t.recurrence !== null]),
    ).toEqual([
      ["2026-12-07", true, false],
      ["2026-12-14", false, true],
    ]);
  });

  it("휴지통에 간 할 일은 찾을 수 없다(not-found)", () => {
    const c = ctx();
    const data = apply(run(COMMANDS, c), { type: "task.delete", id: "id1" }, c);
    expect(() => apply(data, { type: "task.toggle", id: "id1", done: true }, c)).toThrow(new DomainError("not-found"));
  });
});

describe("데이터 확인(dataProblem, 가져오기)", () => {
  it("명령으로 만든 데이터는 반복·태그·완료·휴지통·쉬는 날이 있어도 맞는 데이터다", () => {
    const c = ctx();
    let data = run(
      [
        { type: "area.create", name: "회사" },
        {
          type: "project.create",
          name: "신년 워크숍 준비",
          areaId: "id1",
          start: "2026-12-01",
          due: "2026-12-18",
          memo: "기획서 링크",
        },
        { type: "project.create", name: "지울 업무", areaId: null, start: null, due: "2026-12-31" },
        { type: "task.create", title: "팀 모임", projectId: "id2", ...day("2026-12-09"), time: "09:30" },
        { type: "task.recur", id: "id4", recurrence: { kind: "daily", interval: 1, until: "2027-03-31" } },
        { type: "task.tag", id: "id4", name: "회의" },
        { type: "task.toggle", id: "id4" },
        {
          type: "quickAdd",
          scope: { kind: "inbox" },
          title: "월세",
          ...day("2026-12-25"),
          recurrence: { kind: "monthly", interval: 1, until: null, monthDay: 25 },
        },
        {
          type: "quickAdd",
          scope: { kind: "inbox" },
          title: "주간 보고",
          ...day("2026-12-14"),
          recurrence: { kind: "weekly", interval: 2, until: null, weekdays: [1, 3] },
        },
        { type: "task.create", title: "생일", projectId: null, ...day("2027-02-28"), time: null },
        { type: "task.create", title: "지울 업무의 할 일", projectId: "id3", ...day(null), time: null },
        { type: "task.create", title: "따로 지운 할 일", projectId: null, ...day(null), time: null },
        { type: "dayOff.add", date: "2026-12-24" },
        { type: "dayOff.remove", date: "2026-12-25" },
      ],
      c,
    );
    for (const command of [
      { type: "task.recur", id: taskId(data, "생일"), recurrence: { kind: "yearly", interval: 1, until: null } },
      { type: "task.update", id: taskId(data, "생일"), patch: { priority: "high" } },
      { type: "task.tag", id: taskId(data, "월세"), name: "#회의" },
      { type: "project.delete", id: projectId(data, "지울 업무") },
      { type: "task.delete", id: taskId(data, "따로 지운 할 일") },
      { type: "project.complete", id: projectId(data, "신년 워크숍 준비") },
    ] satisfies Command[]) {
      data = apply(data, command, c);
    }
    expect(new Set(data.tasks.flatMap((t) => (t.recurrence ? [t.recurrence.kind] : [])))).toEqual(
      new Set(["monthly", "weekly", "yearly"]),
    );
    expect(data.tags).toHaveLength(1);
    expect(data.tasks.filter((t) => t.deletedAt !== null).map((t) => [t.title, t.deletedWithProject])).toEqual([
      ["지울 업무의 할 일", true],
      ["따로 지운 할 일", false],
    ]);
    expect(data.projects.map((p) => [p.name, p.completedAt !== null, p.deletedAt !== null])).toEqual([
      ["신년 워크숍 준비", true, false],
      ["지울 업무", false, true],
    ]);
    expect(data.daysOff).toEqual({ added: ["2026-12-24"], removed: ["2026-12-25"] });

    expect(dataProblem(data)).toBeNull();
    expect(dataProblem(emptyData())).toBeNull();
  });

  it("칸의 타입이나 참조가 틀리면 무엇이 틀렸는지 알린다", () => {
    const data = run([{ type: "task.create", title: "팀 모임", projectId: null, ...day("2026-12-09"), time: "09:30" }]);
    const withTask = (patch: Partial<Task>): Data => ({ ...data, tasks: [{ ...data.tasks[0], ...patch }] });
    expect(dataProblem({ ...data, tasks: [{ ...data.tasks[0], title: 3 }] })).toBe("할 일의 제목 형식이 맞지 않습니다");
    expect(dataProblem(withTask({ time: "9:30" }))).toBe("할 일의 시각 형식이 맞지 않습니다");
    expect(dataProblem(withTask({ deletedAt: "2026-12-09" }))).toBe("할 일의 휴지통에 넣은 시각 형식이 맞지 않습니다");
    expect(dataProblem({ ...data, tasks: [...data.tasks, data.tasks[0]] })).toBe("할 일의 id가 겹칩니다");
    expect(dataProblem(withTask({ projectId: "p9" }))).toBe("할 일이 가리키는 업무가 없습니다");
    expect(dataProblem(withTask({ recurrence: { kind: "monthly", interval: 1, until: null, monthDay: 32 } }))).toBe(
      "할 일의 반복 규칙 형식이 맞지 않습니다",
    );
    expect(
      dataProblem(withTask({ recurrence: { kind: "daily", interval: 1, until: null }, ...day(null), time: null })),
    ).toBe("반복 할 일에 시작일이 없습니다");
  });
});
