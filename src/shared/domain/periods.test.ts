import { describe, expect, it } from "vitest";
import {
  type Command,
  type Ctx,
  type Data,
  DomainError,
  type HolidayList,
  type PlanTask,
  type Scope,
  apply,
  calendar,
  detail,
  emptyData,
  menuBar,
  outsideOf,
  parseQuickAdd,
  purgeExpiredTrash,
  quickAddCommand,
  record,
  resolveScope,
  scopeView,
  search,
  sidebar,
  startHistory,
  timeline,
  undo,
} from "./index";

const TODAY = "2026-12-09";
const NO_HOLIDAYS: HolidayList = { coveredYears: [2026, 2027], holidays: [] };

function ctx(today = TODAY): Ctx {
  let n = 0;
  return { today, now: `${today}T10:00:00`, newId: () => `id${++n}` };
}

const run = (commands: Command[], c: Ctx = ctx(), from: Data = emptyData()): Data =>
  commands.reduce((data, command) => apply(data, command, c), from);

const span = (start: string | null, due: string | null) => ({ start, due });
const area = (name: string): Command => ({ type: "area.create", name });
const project = (name: string, areaId: string | null, start: string | null, due: string | null): Command => ({
  type: "project.create",
  name,
  areaId,
  start,
  due,
});
const task = (title: string, projectId: string | null, start: string | null, due: string | null): Command => ({
  type: "task.create",
  title,
  projectId,
  start,
  due,
  time: null,
});

const find = <T extends { id: string }>(items: T[], id: string): T => {
  const item = items.find((x) => x.id === id);
  if (!item) throw new Error(`없다: ${id}`);
  return item;
};
const taskOf = (data: Data, id: string) => find(data.tasks, id);

const outline = (data: Data, scope: Scope, today = TODAY) =>
  scopeView(data, scope, today, NO_HOLIDAYS).groups.map((g) => [g.date ?? g.kind, g.rows.map((r) => r.title)]);

const codeOf = (act: () => unknown) => {
  try {
    act();
    return null;
  } catch (e) {
    return e instanceof DomainError ? e.code : String(e);
  }
};

describe("여러 날에 걸친 할 일", () => {
  const data = run([
    task("시작일부터 마감까지", null, "2026-12-08", "2026-12-10"),
    task("시작일만", null, "2026-12-01", null),
    task("마감만", null, null, "2026-12-11"),
    task("앞으로", null, "2026-12-12", "2026-12-20"),
    task("지난 마감", null, "2026-12-01", "2026-12-08"),
  ]);
  const ongoing = (today: string) => outline(data, { kind: "today" }, today).find(([kind]) => kind === "ongoing")?.[1];
  const slipped = (today: string) => outline(data, { kind: "today" }, today).find(([kind]) => kind === "slipped")?.[1];

  it("시작일부터 마감까지 날마다 오늘에 나오고, 마감이 지나면 밀린 할 일이 된다", () => {
    expect(ongoing("2026-12-07")).not.toContain("시작일부터 마감까지");
    for (const day of ["2026-12-08", "2026-12-09", "2026-12-10"]) expect(ongoing(day)).toContain("시작일부터 마감까지");
    expect(ongoing("2026-12-11")).not.toContain("시작일부터 마감까지");
    expect(slipped("2026-12-11")).toContain("시작일부터 마감까지");
  });

  it("시작일만 있으면 완료할 때까지 오늘에 나오고 밀리지 않는다", () => {
    expect(ongoing("2027-03-01")).toEqual(["시작일만"]);
    expect(slipped("2027-03-01")).not.toContain("시작일만");
  });

  it("마감만 있으면 마감 날에만 오늘에 나온다", () => {
    expect(ongoing("2026-12-10")).not.toContain("마감만");
    expect(ongoing("2026-12-11")).toContain("마감만");
    expect(slipped("2026-12-12")).toContain("마감만");
  });

  it("다음 7일에서는 처음 걸리는 날에 한 번만 나온다. 이미 시작한 것은 오늘에 나온다", () => {
    expect(outline(data, { kind: "next7" })).toEqual([
      ["slipped", ["지난 마감"]],
      ["2026-12-09", ["시작일부터 마감까지", "시작일만"]],
      ["2026-12-11", ["마감만"]],
      ["2026-12-12", ["앞으로"]],
    ]);
  });

  it("오늘과 메뉴 막대 아이콘은 우선순위가 같으면 마감이 가까운 것부터 놓는다", () => {
    const sorted = run([
      task("마감 없음", null, "2026-12-01", null),
      task("20일까지", null, "2026-12-01", "2026-12-20"),
      task("10일까지", null, "2026-12-08", "2026-12-10"),
      task("급하지 않아도 높음", null, "2026-12-01", "2026-12-31"),
      { type: "task.update", id: "id4", patch: { priority: "high" } },
    ]);
    const expected = ["급하지 않아도 높음", "10일까지", "20일까지", "마감 없음"];
    expect(outline(sorted, { kind: "today" })).toEqual([["ongoing", expected]]);
    expect(menuBar(sorted, TODAY, NO_HOLIDAYS).groups[0].tasks.map((t) => t.title)).toEqual(expected);
  });

  it("줄에는 그 할 일의 남은 기간을 준다. 하루짜리(오늘에서는 모두 D-Day라 뜻이 없다), 밀린 것, 날짜가 하나뿐인 것에는 없다", () => {
    const rows = run([
      project("워크숍 준비", null, null, "2026-12-30"),
      task("여러 날", "id1", "2026-12-08", "2026-12-10"),
      task("하루", "id1", "2026-12-09", "2026-12-09"),
      task("마감 없음", "id1", "2026-12-01", null),
      task("밀림", "id1", "2026-12-01", "2026-12-08"),
      task("마감만", "id1", null, "2026-12-20"),
    ]);
    const labels = scopeView(rows, { kind: "project", projectId: "id1" }, TODAY, NO_HOLIDAYS).groups[0].rows.map(
      (r) => [r.title, r.remaining?.label ?? null],
    );
    expect(new Map(labels.map(([title, label]) => [title, label]))).toEqual(
      new Map([
        ["여러 날", "D-1"],
        ["하루", null],
        ["마감 없음", null],
        ["밀림", null],
        ["마감만", null],
      ]),
    );
  });
});

describe("시각은 하루짜리에만 있다(여러 날에 걸치면 어느 날의 시각인지 알 수 없다)", () => {
  const meeting = run([{ type: "task.create", title: "회의", projectId: null, ...span(TODAY, TODAY), time: "14:00" }]);

  it("여러 날로 늘이거나 날짜 하나를 지우면 시각이 지워지고, 실행 취소하면 돌아온다", () => {
    const longer = record(
      startHistory(meeting),
      { type: "task.update", id: "id1", patch: { due: "2026-12-11" } },
      ctx(),
    );
    expect(taskOf(longer.data, "id1")).toMatchObject({ ...span(TODAY, "2026-12-11"), time: null });
    expect(taskOf(undo(longer).data, "id1").time).toBe("14:00");
    expect(
      taskOf(apply(meeting, { type: "task.update", id: "id1", patch: { start: null } }, ctx()), "id1").time,
    ).toBeNull();
  });

  it("만들 때, 날짜 창에서 정할 때, 캘린더의 시간 칸에 놓을 때도 여러 날짜리에는 시각이 붙지 않는다", () => {
    const period = span("2026-12-14", "2026-12-16");
    const made = run([{ type: "task.create", title: "일", projectId: null, ...period, time: "09:00" }]);
    expect(taskOf(made, "id1").time).toBeNull();
    const planned = apply(
      meeting,
      { type: "task.schedule", id: "id1", plan: { ...period, time: "09:00", recurrence: null } },
      ctx(),
    );
    expect(taskOf(planned, "id1")).toMatchObject({ ...period, time: null });
    const dropped = apply(planned, { type: "task.move", id: "id1", date: "2026-12-15", time: "10:00" }, ctx());
    expect(taskOf(dropped, "id1")).toMatchObject({ ...span("2026-12-15", "2026-12-17"), time: null });
  });
});

describe("여러 날에 걸친 반복 할 일", () => {
  const weekly: Command = {
    type: "task.recur",
    id: "id1",
    recurrence: { kind: "weekly", interval: 1, weekdays: [1], until: null },
  };

  it("완료하면 다음 할 일이 같은 길이의 기간을 갖는다", () => {
    const data = run([task("주간 점검", null, "2026-12-07", "2026-12-09"), weekly, { type: "task.toggle", id: "id1" }]);
    expect(data.tasks.map((t) => [t.start, t.due])).toEqual([
      ["2026-12-07", "2026-12-09"],
      ["2026-12-14", "2026-12-16"],
    ]);
  });

  it("시작일이 없으면 반복할 수 없고, 반복하는 할 일의 시작일은 지울 수 없다", () => {
    const dueOnly = run([task("점검", null, null, "2026-12-09")]);
    expect(codeOf(() => apply(dueOnly, weekly, ctx()))).toBe("recurrence-needs-date");
    const repeating = run([task("점검", null, "2026-12-07", "2026-12-09"), weekly]);
    expect(codeOf(() => apply(repeating, { type: "task.update", id: "id1", patch: { start: null } }, ctx()))).toBe(
      "recurrence-needs-date",
    );
    expect(codeOf(() => apply(repeating, { type: "task.update", id: "id1", patch: { due: null } }, ctx()))).toBeNull();
  });

  it("캘린더의 앞으로의 반복 일정도 같은 길이다. 보이는 범위보다 먼저 시작해 범위에 걸치는 회차도 나온다", () => {
    const data = run([task("주간 점검", null, "2026-12-07", "2026-12-09"), weekly]);
    const upcoming = (first: string, last: string) =>
      calendar(data, { hidden: [], range: { first, last } }, TODAY, NO_HOLIDAYS).upcoming.map((u) => [u.first, u.last]);
    expect(upcoming("2026-12-14", "2026-12-27")).toEqual([
      ["2026-12-14", "2026-12-16"],
      ["2026-12-21", "2026-12-23"],
    ]);
    expect(upcoming("2026-12-16", "2026-12-16")).toEqual([["2026-12-14", "2026-12-16"]]);
    expect(upcoming("2026-12-17", "2026-12-20")).toEqual([]);
  });
});

describe("마감이 없는 업무", () => {
  const data = run([area("회사"), project("언젠가", "id1", null, null), project("급함", "id1", null, "2026-12-10")]);

  it("사이드바와 리스트에는 마감 있는 업무 뒤에 나오고, 마감 임박과 캘린더에는 나오지 않는다", () => {
    expect(sidebar(data, TODAY, NO_HOLIDAYS).areas[0].projects.map((p) => [p.name, p.remaining?.label])).toEqual([
      ["급함", "D-1"],
      ["언젠가", undefined],
    ]);
    expect(outline(data, { kind: "area", areaId: "id1" })).toEqual([["open", ["급함", "언젠가"]]]);
    expect(outline(data, { kind: "deadlines" })).toEqual([["soon", ["급함"]]]);
    expect(calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS).projects.map((p) => p.name)).toEqual(["급함"]);
  });

  it("마감 임박에서는 마감 없이 추가할 수 없다(추가해도 그 범위에 나오지 않아 사라진 것처럼 보인다)", () => {
    const add = (scope: Scope) => codeOf(() => apply(data, { type: "quickAdd", scope, title: "언젠가" }, ctx()));
    expect(add({ kind: "deadlines" })).toBe("due-required");
    expect([add({ kind: "area", areaId: "id1" }), add({ kind: "unclassified" })]).toEqual([null, null]);
  });

  it("마감을 지울 수 있고, 시작일만 있으면 캘린더에 그 하루로 나온다", () => {
    const started = apply(data, { type: "project.update", id: "id3", patch: span("2026-12-14", null) }, ctx());
    expect(
      calendar(started, { hidden: [] }, TODAY, NO_HOLIDAYS).projects.map((p) => [p.name, p.start, p.due, p.remaining]),
    ).toEqual([["급함", "2026-12-14", "2026-12-14", null]]);
  });
});

describe("리스트", () => {
  const base = run([
    area("회사 워크숍 계획"),
    project("워크숍 안내", "id1", "2026-12-01", "2026-12-18"),
    project("참가 신청", "id1", null, null),
    task("숙소 예약", "id2", "2026-12-08", "2026-12-10"),
    task("문구 정리", "id2", null, null),
    task("신청서 양식", "id3", null, null),
    { type: "task.toggle", id: "id5" },
    area("동호회"),
  ]);
  const areaDetail = (data: Data, id = "id1") => {
    const d = detail(data, { kind: "area", id }, TODAY, NO_HOLIDAYS);
    if (d?.kind !== "area") throw new Error("리스트 상세가 없다");
    return d;
  };

  it("기간과 메모를 고치면 사이드바와 상세에 남은 기간이 나온다. 진행률은 안의 할 일을 모두 합친다", () => {
    const data = apply(
      base,
      {
        type: "area.update",
        id: "id1",
        patch: { ...span("2026-12-01", "2027-01-08"), memo: "배경", name: " 워크숍 계획 " },
      },
      ctx(),
    );
    expect(sidebar(data, TODAY, NO_HOLIDAYS).areas[0]).toMatchObject({
      name: "워크숍 계획",
      remaining: { label: "D-30" },
    });
    expect(areaDetail(data)).toMatchObject({
      area: { memo: "배경", start: "2026-12-01" },
      row: { progress: { done: 1, total: 3 }, projects: { open: 2, total: 2 } },
      completedOn: null,
    });
    expect(codeOf(() => apply(data, { type: "area.update", id: "id1", patch: { start: "2027-02-01" } }, ctx()))).toBe(
      "start-after-due",
    );
  });

  describe("완료", () => {
    const done = apply(base, { type: "area.complete", id: "id1" }, ctx());

    it("안의 업무와 할 일도 함께 완료되고, 사이드바에서 빠져 완료 목록에 나온다", () => {
      expect(sidebar(done, TODAY, NO_HOLIDAYS).areas.map((a) => a.name)).toEqual(["동호회"]);
      expect(done.projects.every((p) => p.completedAt !== null)).toBe(true);
      expect(done.tasks.every((t) => t.completedAt !== null)).toBe(true);
      expect(outline(done, { kind: "completed" })).toEqual([
        ["2026-12-09", ["회사 워크숍 계획", "워크숍 안내", "참가 신청", "숙소 예약", "문구 정리", "신청서 양식"]],
      ]);
      expect(areaDetail(done)).toMatchObject({ completedOn: "2026-12-09", row: { done: true } });
    });

    it("완료한 리스트를 열면 완료한 업무가 보이고 빠른 추가는 없다", () => {
      const scope: Scope = { kind: "area", areaId: "id1" };
      expect(outline(done, scope)).toEqual([["done", ["워크숍 안내", "참가 신청"]]]);
      expect(scopeView(done, scope, TODAY, NO_HOLIDAYS).quickAdd).toBeNull();
      expect(resolveScope(done, scope)).toEqual(scope);
    });

    it("완료한 리스트에는 업무를 만들거나 옮겨 넣을 수 없고, 안에 있던 업무는 그대로 고칠 수 있다", () => {
      const outside = apply(done, project("바깥 업무", null, null, null), { ...ctx(), newId: () => "p9" });
      expect(codeOf(() => apply(done, project("새 업무", "id1", null, null), ctx()))).toBe("area-completed");
      expect(codeOf(() => apply(outside, { type: "project.update", id: "p9", patch: { areaId: "id1" } }, ctx()))).toBe(
        "area-completed",
      );
      expect(
        codeOf(() => apply(done, { type: "project.update", id: "id2", patch: { memo: "마무리" } }, ctx())),
      ).toBeNull();
    });

    it("되돌리면 리스트만 진행 중이 된다. 안의 업무를 되돌리면 리스트도 함께 되돌아와 사이드바에서 찾을 수 있다", () => {
      const reopened = apply(done, { type: "area.reopen", id: "id1" }, ctx());
      expect(sidebar(reopened, TODAY, NO_HOLIDAYS).areas[0]).toMatchObject({
        name: "회사 워크숍 계획",
        projects: [],
      });

      const projectReopened = apply(done, { type: "project.reopen", id: "id2" }, ctx());
      expect(sidebar(projectReopened, TODAY, NO_HOLIDAYS).areas[0]).toMatchObject({
        name: "회사 워크숍 계획",
        projects: [{ name: "워크숍 안내" }],
      });
    });
  });

  describe("휴지통", () => {
    const c = ctx();
    const at = (now: string): Ctx => ({ ...c, today: now.slice(0, 10), now });
    const before = apply(base, { type: "task.delete", id: "id6" }, at("2026-12-09T09:00:00"));
    const deleted = apply(before, { type: "area.delete", id: "id1" }, at("2026-12-09T11:00:00"));
    const trash: Scope = { kind: "trash" };

    it("안의 업무, 할 일과 함께 가고, 휴지통에서 리스트 아래에 묶인다. 그 전에 지운 것은 따로 남는다", () => {
      expect(outline(deleted, trash)).toEqual([
        ["2026-12-09", ["회사 워크숍 계획", "워크숍 안내", "숙소 예약", "문구 정리", "참가 신청", "신청서 양식"]],
      ]);
      expect(sidebar(deleted, TODAY, NO_HOLIDAYS)).toMatchObject({ areas: [{ name: "동호회" }], unclassified: [] });
      expect(resolveScope(deleted, { kind: "area", areaId: "id1" })).toEqual({ kind: "today" });
      expect(detail(deleted, { kind: "area", id: "id1" }, TODAY, NO_HOLIDAYS)).toBeNull();
    });

    it("복원하면 함께 지운 것만 제자리로 돌아온다", () => {
      const restored = apply(deleted, { type: "area.restore", id: "id1" }, c);
      expect(restored).toEqual(before);
      expect(outline(restored, trash)).toEqual([["2026-12-09", ["신청서 양식"]]]);
    });

    it("업무만 복원하면 리스트가 휴지통에 있으니 미분류로 간다", () => {
      const restored = apply(deleted, { type: "project.restore", id: "id2" }, c);
      expect(sidebar(restored, TODAY, NO_HOLIDAYS).unclassified.map((p) => p.name)).toEqual(["워크숍 안내"]);
      expect(outline(restored, { kind: "project", projectId: "id2" })).toEqual([
        ["open", ["숙소 예약"]],
        ["done", ["문구 정리"]],
      ]);
      expect(outline(restored, trash)).toEqual([["2026-12-09", ["회사 워크숍 계획", "참가 신청", "신청서 양식"]]]);
    });

    it("영구 삭제하면 함께 지운 것도 없어지고, 따로 지운 것과 복원한 업무는 남는다", () => {
      const purged = apply(deleted, { type: "area.purge", id: "id1" }, c);
      expect([purged.areas, purged.projects, purged.tasks].map((items) => items.map((x) => x.id))).toEqual([
        ["id7"],
        [],
        ["id6"],
      ]);
      const kept = run(
        [
          { type: "project.restore", id: "id2" },
          { type: "area.purge", id: "id1" },
        ],
        c,
        deleted,
      );
      expect(kept.projects.map((p) => [p.id, p.areaId])).toEqual([["id2", null]]);
    });

    it("30일이 지나면 리스트도 정리되고, 실행 취소 기록에서도 사라져 되살아나지 않는다", () => {
      const history = record(startHistory(before), { type: "area.delete", id: "id1" }, at("2026-12-09T11:00:00"));
      const kept = purgeExpiredTrash(history, "2027-01-08");
      expect(kept.data.areas.map((a) => a.name)).toEqual(["회사 워크숍 계획", "동호회"]);
      const purged = purgeExpiredTrash(history, "2027-01-09");
      expect(purged.data.areas.map((a) => a.name)).toEqual(["동호회"]);
      expect(undo(purged).data.areas.map((a) => a.name)).toEqual(["동호회"]);
    });
  });

  it("이름과 메모로 검색된다", () => {
    const data = apply(base, { type: "area.update", id: "id7", patch: { memo: "설문 안내" } }, ctx());
    expect(search(data, "설문", TODAY, NO_HOLIDAYS).map((r) => [r.kind, r.title])).toEqual([["area", "동호회"]]);
    expect(search(data, "워크숍 계획", TODAY, NO_HOLIDAYS).map((r) => r.kind)).toEqual(["area"]);
  });
});

describe("통째로 옮기기(period.move): 미루는 일이라 안에 든 것을 하나씩 다시 끌지 않게 함께 옮긴다", () => {
  const base = run([
    area("워크숍 계획"),
    project("워크숍 안내", "id1", "2026-12-01", "2026-12-18"),
    task("숙소 예약", "id2", "2026-12-08", "2026-12-10"),
    task("날짜 없음", "id2", null, null),
    task("끝낸 일", "id2", "2026-12-01", "2026-12-02"),
    { type: "task.toggle", id: "id5" },
    project("끝낸 업무", "id1", "2026-11-01", "2026-11-30"),
    { type: "project.complete", id: "id6" },
    project("다른 업무", null, "2026-12-01", "2026-12-31"),
    { type: "area.update", id: "id1", patch: span("2026-12-01", "2027-01-08") },
  ]);
  const periods = (data: Data) =>
    new Map([
      ...data.areas.map((a) => [a.name, [a.start, a.due]] as const),
      ...data.projects.map((p) => [p.name, [p.start, p.due]] as const),
      ...data.tasks.map((t) => [t.title, [t.start, t.due]] as const),
    ]);

  it("업무를 옮기면 완료하지 않은 할 일이 같은 날 수만큼 함께 움직이고, 실행 취소 한 번에 모두 돌아온다", () => {
    const moved = record(startHistory(base), { type: "period.move", kind: "project", id: "id2", days: 3 }, ctx());
    expect(periods(moved.data)).toEqual(
      new Map([
        ...periods(base),
        ["워크숍 안내", ["2026-12-04", "2026-12-21"]],
        ["숙소 예약", ["2026-12-11", "2026-12-13"]],
      ]),
    );
    expect(undo(moved).data).toEqual(base);
  });

  it("리스트를 옮기면 진행 중인 업무와 그 할 일까지 함께 움직인다", () => {
    const moved = apply(base, { type: "period.move", kind: "area", id: "id1", days: -1 }, ctx());
    expect(periods(moved)).toEqual(
      new Map([
        ...periods(base),
        ["워크숍 계획", ["2026-11-30", "2027-01-07"]],
        ["워크숍 안내", ["2026-11-30", "2026-12-17"]],
        ["숙소 예약", ["2026-12-07", "2026-12-09"]],
      ]),
    );
  });

  it("끝을 늘이거나 줄이면 그것만 바뀐다", () => {
    const shorter = apply(base, { type: "project.update", id: "id2", patch: { due: "2026-12-09" } }, ctx());
    expect(periods(shorter)).toEqual(new Map([...periods(base), ["워크숍 안내", ["2026-12-01", "2026-12-09"]]]));
  });

  it("완료한 것은 옮길 수 없다", () => {
    const done = apply(base, { type: "area.complete", id: "id1" }, ctx());
    for (const [kind, id] of [
      ["area", "id1"],
      ["project", "id2"],
      ["task", "id3"],
    ] as const)
      expect(codeOf(() => apply(done, { type: "period.move", kind, id, days: 1 }, ctx()))).toBe("not-movable");
  });
});

describe("타임라인의 세 단계", () => {
  const base = run([
    area("워크숍 계획"),
    project("워크숍 안내", "id1", "2026-12-01", "2026-12-18"),
    task("끝낸 일", "id2", "2026-12-01", "2026-12-02"),
    task("앞으로", "id2", "2026-12-17", "2026-12-22"),
    task("지금", "id2", "2026-12-08", "2026-12-10"),
    task("밀림", "id2", "2026-12-03", "2026-12-04"),
    task("기간 없음", "id2", null, null),
    { type: "task.toggle", id: "id3" },
    task("기본함 일", null, "2026-12-09", "2026-12-09"),
    area("분류만 하는 리스트"),
    area("기간만 정한 리스트"),
    { type: "area.update", id: "id10", patch: span("2026-12-01", "2027-02-01") },
  ]);
  const view = (showsDone = false) => timeline(base, TODAY, NO_HOLIDAYS, { showsDone });
  const states = (tasks: PlanTask[]) => tasks.map((t) => [t.name, t.state]);

  it("리스트 아래에 업무, 업무 아래에 시작하는 날 순의 할 일을 두고, 기본함은 맨 아래다. 업무도 기간도 없는 리스트는 나오지 않는다", () => {
    const { groups } = view();
    expect(groups.map((g) => [g.area?.name ?? g.key, g.projects.map((p) => p.name)])).toEqual([
      ["워크숍 계획", ["워크숍 안내"]],
      ["기간만 정한 리스트", []],
      ["inbox", []],
    ]);
    expect(states(groups[0].projects[0].tasks)).toEqual([
      ["밀림", "slipped"],
      ["지금", "ongoing"],
      ["앞으로", "later"],
      ["기간 없음", "undated"],
    ]);
    expect(states(groups[2].tasks)).toEqual([["기본함 일", "ongoing"]]);
  });

  it("완료한 할 일은 요청할 때만 준다. 진행률에는 늘 센다. 기본함의 완료한 할 일은 끝없이 쌓여 요청해도 주지 않는다", () => {
    const inboxDone = apply(base, { type: "task.toggle", id: "id8" }, ctx());
    expect(timeline(inboxDone, TODAY, NO_HOLIDAYS, { showsDone: true }).groups.map((g) => g.key)).not.toContain(
      "inbox",
    );
    expect(states(view(true).groups[0].projects[0].tasks)[0]).toEqual(["끝낸 일", "done"]);
    expect(view().groups[0].progress).toEqual({ done: 1, total: 5 });
  });

  it("위 단계의 기간을 함께 주어 벗어난 날 수를 셀 수 있고, 날짜 없는 리스트에는 안의 것들이 걸친 기간을 준다", () => {
    const [group] = view().groups;
    const later = group.projects[0].tasks.find((t) => t.name === "앞으로");
    expect(later && outsideOf(later.period, later.parent ?? undefined)).toEqual({ before: 0, after: 4 });
    expect(group.area?.period).toEqual(span(null, null));
    expect(group.covered).toEqual(span("2026-12-01", "2026-12-22"));
  });

  it("보이는 기간은 세 단계의 모든 날짜를 담는다", () => {
    expect(view().range).toEqual({ first: "2026-11-17", last: "2027-02-15" });
  });
});

describe("캘린더의 여러 날짜리 할 일", () => {
  it("첫날과 마지막 날을 주고, 날짜가 하나뿐이면 그 하루다", () => {
    const data = run([
      task("사흘", null, "2026-12-08", "2026-12-10"),
      task("마감만", null, null, "2026-12-11"),
      task("시작일만", null, "2026-12-12", null),
      task("날짜 없음", null, null, null),
    ]);
    expect(calendar(data, { hidden: [] }, TODAY, NO_HOLIDAYS).tasks.map((t) => [t.title, t.first, t.last])).toEqual([
      ["사흘", "2026-12-08", "2026-12-10"],
      ["마감만", "2026-12-11", "2026-12-11"],
      ["시작일만", "2026-12-12", "2026-12-12"],
    ]);
  });

  it("끌면 길이를 그대로 두고 옮긴다. 날짜가 하나뿐이면 그 날짜만 옮기고, 시간 칸에 놓으면 그날 하루짜리가 된다", () => {
    const data = run([task("사흘", null, "2026-12-08", "2026-12-10"), task("마감만", null, null, "2026-12-11")]);
    const move = (id: string, date: string, time: string | null) =>
      taskOf(apply(data, { type: "task.move", id, date, time }, ctx()), id);
    expect(move("id1", "2026-12-14", null)).toMatchObject(span("2026-12-14", "2026-12-16"));
    expect(move("id2", "2026-12-14", null)).toMatchObject(span(null, "2026-12-14"));
    expect(move("id2", "2026-12-14", "15:00")).toMatchObject({ ...span("2026-12-14", "2026-12-14"), time: "15:00" });
  });
});

describe("빠른 추가의 기간(오늘은 12월 9일 수요일)", () => {
  const INBOX: Scope = { kind: "inbox" };
  const read = (text: string, scope: Scope = INBOX, today = TODAY) => {
    const parsed = parseQuickAdd(text, scope, today, []);
    return parsed && [parsed.title, parsed.start, parsed.due];
  };

  it('"까지"는 마감, "부터"는 시작일로 읽고, 둘을 함께 쓰면 기간이다. 순서는 상관없다', () => {
    expect(read("금요일까지 보고서")).toEqual(["보고서", null, "2026-12-11"]);
    expect(read("내일부터 보고서")).toEqual(["보고서", "2026-12-10", null]);
    expect(read("내일부터 금요일까지 보고서")).toEqual(["보고서", "2026-12-10", "2026-12-11"]);
    expect(read("보고서 금요일까지 내일부터")).toEqual(["보고서", "2026-12-10", "2026-12-11"]);
    expect(read("오늘부터 3일 뒤까지 교육")).toEqual(["교육", "2026-12-09", "2026-12-12"]);
  });

  it('"~"로 이은 두 날짜는 기간이고, "~"까지 제목에서 빠진다', () => {
    expect(read("12/14~12/18 출장")).toEqual(["출장", "2026-12-14", "2026-12-18"]);
    expect(read("출장 12월 14일 ~ 12월 18일")).toEqual(["출장", "2026-12-14", "2026-12-18"]);
    expect(read("12/28~1/3까지 휴가")).toEqual(["휴가", "2026-12-28", "2027-01-03"]);
    expect(parseQuickAdd("출장 12/14 ~ 12/18", INBOX, TODAY, [])?.matched).toEqual([{ start: 3, end: 16 }]);
  });

  it("오늘을 기준으로 따로 읽어 순서가 뒤집힌 두 날짜는 시작일 뒤의 마감, 마감 앞의 시작일로 맞춘다", () => {
    expect(read("월요일부터 금요일까지 교육")).toEqual(["교육", "2026-12-14", "2026-12-18"]);
    expect(read("12/1~12/18 워크숍 계획")).toEqual(["워크숍 계획", "2026-12-01", "2026-12-18"]);
  });

  it('"~" 뒤가 날짜가 아니면 읽지 않고 제목에 남긴다', () => {
    for (const title of ["12/14~ 출장", "3시~5시 회의", "12/14~18 출장"])
      expect(read(title)).toEqual([title, null, null]);
  });

  it("시각이나 반복을 함께 쓰면 하루짜리로 읽고, 두 날짜와 함께 쓴 시각과 반복은 제목에 남긴다", () => {
    expect(read("금요일까지 3시 보고서")).toEqual(["보고서", "2026-12-11", "2026-12-11"]);
    expect(read("내일부터 매일 운동")).toEqual(["운동", "2026-12-10", "2026-12-10"]);
    expect(read("내일부터 금요일까지 3시 교육")).toEqual(["3시 교육", "2026-12-10", "2026-12-11"]);
    expect(read("내일부터 금요일까지 매일 운동")).toEqual(["매일 운동", "2026-12-10", "2026-12-11"]);
  });

  it("업무를 만드는 범위에서도 기간을 읽고, 말 없이 쓴 날짜는 마감이다", () => {
    const AREA: Scope = { kind: "deadlines" };
    expect(read("12/14~12/18 행사", AREA)).toEqual(["행사", "2026-12-14", "2026-12-18"]);
    expect(read("내일부터 행사", AREA)).toEqual(["행사", "2026-12-10", null]);
    expect(read("12/18 행사", AREA)).toEqual(["행사", null, "2026-12-18"]);
  });

  it("오늘과 다음 7일에서 추가할 때 시작일이 없으면 오늘로 넣는다. 이미 지난 마감에는 넣지 않는다", () => {
    const added = (text: string, scope: Scope) => {
      const command = quickAddCommand(scope, text, parseQuickAdd(text, scope, TODAY, []), undefined);
      const [made] = apply(emptyData(), command, ctx()).tasks;
      return [made.start, made.due];
    };
    for (const kind of ["today", "next7"] as const) {
      expect(added("금요일까지 보고서", { kind })).toEqual([TODAY, "2026-12-11"]);
      expect(added("내일부터 보고서", { kind })).toEqual(["2026-12-10", null]);
      expect(added("보고서", { kind })).toEqual([TODAY, TODAY]);
      expect(added("이번 주 월요일까지 보고서", { kind })).toEqual([null, "2026-12-07"]);
    }
    expect(added("금요일까지 보고서", INBOX)).toEqual([null, "2026-12-11"]);
  });
});
