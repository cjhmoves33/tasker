import { describe, expect, it } from "vitest";
import {
  type AiChange,
  type AiMarks,
  AiRejection,
  type Command,
  type Ctx,
  type Data,
  type HolidayList,
  NO_MARKS,
  aiCommand,
  aiFind,
  aiGet,
  aiOverview,
  aiReply,
  aiRevert,
  apply,
  dataProblem,
  describeMarks,
  emptyData,
  isReverted,
  markAiChanges,
  record,
  startHistory,
  undo,
} from "./index";

const TODAY = "2026-12-09";
const NO_HOLIDAYS: HolidayList = { coveredYears: [2026, 2027], holidays: [] };

function ctx(now = `${TODAY}T10:00:00`): Ctx {
  return { today: now.slice(0, 10), now, newId: () => crypto.randomUUID() };
}

const on = (date: string) => ({ start: date, due: date });

const run = (commands: Command[], start: Data = emptyData()): Data =>
  commands.reduce((data, command) => apply(data, command, ctx()), start);

const change = (data: Data, asked: AiChange): Data => apply(data, aiCommand(data, asked, ctx()), ctx());

function rejectionOf(data: Data, asked: AiChange): { problem: string; what: string } | null {
  try {
    aiCommand(data, asked, ctx());
    return null;
  } catch (e) {
    if (!(e instanceof AiRejection)) throw e;
    return { problem: e.problem, what: e.what };
  }
}

function task(data: Data, title: string) {
  const found = data.tasks.find((t) => t.title === title);
  if (!found) throw new Error(`할 일이 없다: ${title}`);
  return found;
}

function project(data: Data, name: string) {
  const found = data.projects.find((p) => p.name === name);
  if (!found) throw new Error(`업무가 없다: ${name}`);
  return found;
}

const taskRef = (data: Data, title: string) => ({ kind: "task", id: task(data, title).id }) as const;
const projectRef = (data: Data, name: string) => ({ kind: "project", id: project(data, name).id }) as const;

const itemIn = (data: Data, ref: { kind: "task" | "project"; id: string }) =>
  aiGet(data, [ref], TODAY, NO_HOLIDAYS).items[0];

const versionOf = (data: Data, title: string) => itemIn(data, taskRef(data, title)).version;

const newTask = (title: string, more: Partial<Extract<Command, { type: "task.create" }>> = {}): Command => ({
  type: "task.create",
  title,
  projectId: null,
  start: null,
  due: null,
  time: null,
  ...more,
});

const work = run([
  { type: "area.create", name: "사내 행사" },
  { type: "project.create", name: "송년회 준비", areaId: null, start: null, due: "2026-12-20" },
  newTask("초대장 만들기", { ...on(TODAY), memo: "포스터 먼저" }),
  newTask("태그 붙은 일"),
]);
const tagged = run([{ type: "task.tag", id: task(work, "태그 붙은 일").id, name: "급함" }], work);

describe("AI가 추가하기", () => {
  it("할 일의 기간·시각·업무·우선순위·태그·반복·메모를 모두 넣는다", () => {
    const after = change(tagged, {
      kind: "add",
      tasks: [
        {
          title: "송년회 회의",
          projectId: project(tagged, "송년회 준비").id,
          ...on("2026-12-14"),
          time: "15:00",
          priority: "high",
          tagIds: [tagged.tags[0].id],
          recurrence: { kind: "weekly", interval: 1, weekdays: [1], until: null },
          memo: "안건: 포스터",
        },
      ],
    });
    expect(task(after, "송년회 회의")).toMatchObject({
      projectId: project(tagged, "송년회 준비").id,
      ...on("2026-12-14"),
      time: "15:00",
      priority: "high",
      tagIds: [tagged.tags[0].id],
      recurrence: { kind: "weekly", interval: 1, weekdays: [1], until: null },
      memo: "안건: 포스터",
    });
    expect(dataProblem(after)).toBeNull();
  });

  it("업무와 그 안의 할 일을 한 번에 만들고, 실행 취소 한 번으로 모두 없앤다", () => {
    const before = startHistory(work);
    const asked: AiChange = {
      kind: "add",
      projects: [
        {
          name: "신년 야유회",
          due: "2026-12-30",
          areaId: work.areas[0].id,
          tasks: [{ title: "장소 고르기" }, { title: "포스터 문구", ...on("2026-12-15") }],
        },
      ],
      tasks: [{ title: "따로 놓는 일" }],
    };
    const after = record(before, aiCommand(work, asked, ctx()), ctx());
    const made = project(after.data, "신년 야유회");
    expect(made).toMatchObject({ areaId: work.areas[0].id, start: null, due: "2026-12-30" });
    expect(task(after.data, "장소 고르기").projectId).toBe(made.id);
    expect(task(after.data, "포스터 문구").projectId).toBe(made.id);
    expect(task(after.data, "따로 놓는 일").projectId).toBeNull();
    expect(undo(after).data).toEqual(work);
  });

  it("하나라도 넣을 수 없으면 어느 것이 왜 안 되는지 알리고 아무것도 넣지 않는다", () => {
    expect(
      rejectionOf(work, {
        kind: "add",
        tasks: [{ title: "되는 일" }, { title: "안 되는 일", projectId: "없는 업무" }],
      }),
    ).toEqual({ problem: "unknown-project", what: "안 되는 일" });
    expect(
      rejectionOf(work, { kind: "add", projects: [{ name: "거꾸로", start: "2026-12-30", due: "2026-12-20" }] }),
    ).toEqual({ problem: "start-after-due", what: "거꾸로" });
  });

  it("없는 업무나 리스트를 가리키면, 넣으려던 것이 아니라 그 업무나 리스트가 없다고 알린다", () => {
    expect(rejectionOf(work, { kind: "add", projects: [{ name: "새 업무", due: TODAY, areaId: "없음" }] })).toEqual({
      problem: "unknown-area",
      what: "새 업무",
    });
    const { id } = task(work, "초대장 만들기");
    const version = versionOf(work, "초대장 만들기");
    expect(rejectionOf(work, { kind: "update", tasks: [{ id, version, projectId: "없음" }] })).toEqual({
      problem: "unknown-project",
      what: "초대장 만들기",
    });
    const ref = projectRef(work, "송년회 준비");
    expect(
      rejectionOf(work, {
        kind: "update",
        projects: [{ id: ref.id, version: itemIn(work, ref).version, areaId: "없음" }],
      }),
    ).toEqual({ problem: "unknown-area", what: "송년회 준비" });
  });

  it.each([
    ["날짜가 없는", {}],
    ["시작일만 있는", { start: TODAY }],
    ["마감만 있는", { due: TODAY }],
    ["여러 날에 걸친", { start: TODAY, due: "2026-12-11" }],
  ])("%s 할 일에 시각을 주면 시각을 버리지 않고 거절한다", (_, period) => {
    expect(rejectionOf(work, { kind: "add", tasks: [{ title: "회의", time: "15:00", ...period }] })).toEqual({
      problem: "time-needs-one-day",
      what: "회의",
    });
  });

  it("할 일과 업무에 시작일만, 마감만, 둘 다 넣거나 둘 다 비울 수 있다", () => {
    const after = change(work, {
      kind: "add",
      projects: [{ name: "마감 없는 업무", start: TODAY }, { name: "날짜 없는 업무" }],
      tasks: [
        { title: "금요일까지", due: "2026-12-11" },
        { title: "사흘짜리", start: TODAY, due: "2026-12-11" },
      ],
    });
    expect(project(after, "마감 없는 업무")).toMatchObject({ start: TODAY, due: null });
    expect(project(after, "날짜 없는 업무")).toMatchObject({ start: null, due: null });
    expect(task(after, "금요일까지")).toMatchObject({ start: null, due: "2026-12-11" });
    expect(task(after, "사흘짜리")).toMatchObject({ start: TODAY, due: "2026-12-11" });
  });

  it("휴지통에 있는 리스트는 없는 것으로, 완료한 리스트는 완료됐다고 거절한다", () => {
    const [{ id: areaId }] = work.areas;
    const asked: AiChange = { kind: "add", projects: [{ name: "새 업무", areaId }] };
    expect(rejectionOf(run([{ type: "area.delete", id: areaId }], work), asked)?.problem).toBe("unknown-area");
    expect(rejectionOf(run([{ type: "area.complete", id: areaId }], work), asked)?.problem).toBe("area-completed");
  });

  it("이름이 #으로 시작하거나 대소문자만 다른 태그도 고른 그 태그를 붙이고 새로 만들지 않는다", () => {
    const tags = [
      { id: "샵", name: "#x" },
      { id: "대", name: "PT" },
      { id: "소", name: "pt" },
    ];
    const start = { ...work, tags };
    const added = change(start, { kind: "add", tasks: [{ title: "회의", tagIds: ["샵", "소"] }] });
    expect(added.tags).toEqual(tags);
    expect(task(added, "회의").tagIds).toEqual(["샵", "소"]);
    const edited = change(added, {
      kind: "update",
      tasks: [
        {
          id: task(added, "회의").id,
          version: versionOf(added, "회의"),
          addTagIds: ["대", "소"],
          removeTagIds: ["샵"],
        },
      ],
    });
    expect(edited.tags).toEqual(tags);
    expect(task(edited, "회의").tagIds).toEqual(["소", "대"]);
  });

  it("없는 태그는 만들지 않고 거절한다", () => {
    expect(rejectionOf(work, { kind: "add", tasks: [{ title: "회의", tagIds: ["새 태그"] }] })).toEqual({
      problem: "unknown-tag",
      what: "회의",
    });
  });
});

describe("AI가 고치기", () => {
  it("준 칸만 바꾸고 나머지는 그대로 둔다", () => {
    const after = change(tagged, {
      kind: "update",
      tasks: [
        {
          id: task(tagged, "초대장 만들기").id,
          version: versionOf(tagged, "초대장 만들기"),
          ...on("2026-12-10"),
          time: "09:30",
          addTagIds: [tagged.tags[0].id],
        },
      ],
    });
    expect(task(after, "초대장 만들기")).toEqual({
      ...task(tagged, "초대장 만들기"),
      ...on("2026-12-10"),
      time: "09:30",
      tagIds: [tagged.tags[0].id],
    });
  });

  it("업무의 이름·리스트·기간·메모를 바꾼다", () => {
    const ref = projectRef(work, "송년회 준비");
    const after = change(work, {
      kind: "update",
      projects: [
        {
          id: ref.id,
          version: itemIn(work, ref).version,
          name: "송년회 새로 잡기",
          areaId: work.areas[0].id,
          start: "2026-12-10",
          due: "2026-12-24",
          memo: { append: "장소: 미정" },
        },
      ],
    });
    expect(project(after, "송년회 새로 잡기")).toMatchObject({
      areaId: work.areas[0].id,
      start: "2026-12-10",
      due: "2026-12-24",
      memo: "장소: 미정",
    });
  });

  it("반복과 날짜를 함께 지울 수 있다", () => {
    const repeating = run([newTask("주간 보고", { ...on(TODAY) })]);
    const { id } = task(repeating, "주간 보고");
    const start = run([{ type: "task.recur", id, recurrence: { kind: "daily", interval: 1, until: null } }], repeating);
    const after = change(start, {
      kind: "update",
      tasks: [{ id, version: versionOf(start, "주간 보고"), start: null, due: null, recurrence: null }],
    });
    expect(task(after, "주간 보고")).toMatchObject({ start: null, due: null, time: null, recurrence: null });
  });

  it("날짜와 매월 반복을 함께 바꾸면 옛 날짜가 아니라 새 시작일의 날짜로 반복한다", () => {
    const made = run([newTask("월세", { ...on("2026-12-15") })]);
    const { id } = task(made, "월세");
    const monthly = { kind: "monthly", interval: 1, until: null } as const;
    const start = run([{ type: "task.recur", id, recurrence: monthly }], made);
    const after = change(start, {
      kind: "update",
      tasks: [{ id, version: versionOf(start, "월세"), ...on("2026-12-20"), recurrence: monthly }],
    });
    expect(task(after, "월세")).toMatchObject({ ...on("2026-12-20"), recurrence: { monthDay: 20 } });
  });

  it("하루짜리를 여러 날로 늘이면 시각이 지워지고, 늘이면서 시각을 함께 주면 거절한다", () => {
    const start = run([newTask("회의", { ...on(TODAY), time: "15:00" })]);
    const edit = { id: task(start, "회의").id, version: versionOf(start, "회의"), due: "2026-12-11" };
    const after = change(start, { kind: "update", tasks: [edit] });
    expect(task(after, "회의")).toMatchObject({ start: TODAY, due: "2026-12-11", time: null });
    expect(rejectionOf(start, { kind: "update", tasks: [{ ...edit, time: "16:00" }] })?.problem).toBe(
      "time-needs-one-day",
    );
  });

  it("메모 덧붙이기는 있던 메모를 남기고 새 문단으로 붙인다", () => {
    const after = change(work, {
      kind: "update",
      tasks: [
        {
          id: task(work, "초대장 만들기").id,
          version: versionOf(work, "초대장 만들기"),
          memo: { append: "- 색은 파랑" },
        },
      ],
    });
    expect(task(after, "초대장 만들기").memo).toBe("포스터 먼저\n\n- 색은 파랑");
  });

  it("읽은 뒤 앱에서 바뀐 할 일은 고치지 않고 거절한다", () => {
    const { id } = task(work, "초대장 만들기");
    const version = versionOf(work, "초대장 만들기");
    const edited = run([{ type: "task.update", id, patch: { memo: "포스터 먼저, 색은 초록" } }], work);
    expect(
      rejectionOf(edited, { kind: "update", tasks: [{ id, version, memo: { replace: "AI가 정리한 메모" } }] }),
    ).toEqual({ problem: "changed-since-read", what: "초대장 만들기" });
  });

  it("한 번에 같은 항목을 두 번 고치면, 바뀌었다고 하지 않고 두 번 들어 있다고 알린다", () => {
    const { id } = task(work, "초대장 만들기");
    const version = versionOf(work, "초대장 만들기");
    expect(
      rejectionOf(work, {
        kind: "update",
        tasks: [
          { id, version, title: "초대장 1" },
          { id, version, priority: "high" },
        ],
      }),
    ).toEqual({ problem: "given-twice", what: "초대장 1" });
  });

  describe("300자가 넘어 목록에서 잘린 메모", () => {
    const long = run([newTask("긴 메모", { memo: "가".repeat(301) })]);
    const { id } = task(long, "긴 메모");
    const listed = aiFind(long, { scope: { kind: "inbox" } }, TODAY, NO_HOLIDAYS).items[0];

    it("앞부분만 읽고는 통째로 바꿀 수 없다", () => {
      expect(
        rejectionOf(long, { kind: "update", tasks: [{ id, version: listed.version, memo: { replace: "짧게" } }] }),
      ).toEqual({ problem: "memo-partly-read", what: "긴 메모" });
    });

    it("전체를 읽은 뒤에는 바꿀 수 있다", () => {
      const version = versionOf(long, "긴 메모");
      const after = change(long, { kind: "update", tasks: [{ id, version, memo: { replace: "짧게" } }] });
      expect(task(after, "긴 메모").memo).toBe("짧게");
    });

    it("앞부분만 읽었어도 덧붙이기와 다른 칸 고치기는 된다", () => {
      const after = change(long, {
        kind: "update",
        tasks: [{ id, version: listed.version, priority: "low", memo: { append: "끝" } }],
      });
      expect(task(after, "긴 메모")).toMatchObject({ priority: "low", memo: `${"가".repeat(301)}\n\n끝` });
    });
  });
});

describe("AI가 완료하기", () => {
  it("할 일을 체크하고 다시 푼다", () => {
    const done = change(work, { kind: "complete", items: [taskRef(work, "초대장 만들기")], done: true });
    expect(task(done, "초대장 만들기").completedAt).toBe(`${TODAY}T10:00:00`);
    const reopened = change(done, { kind: "complete", items: [taskRef(work, "초대장 만들기")], done: false });
    expect(task(reopened, "초대장 만들기").completedAt).toBeNull();
  });

  it("업무를 완료하면 남은 할 일도 함께 완료하고, 되돌리면 업무만 다시 연다", () => {
    const start = run([newTask("남은 일", { projectId: project(work, "송년회 준비").id })], work);
    const done = change(start, { kind: "complete", items: [projectRef(start, "송년회 준비")], done: true });
    expect(project(done, "송년회 준비").completedAt).not.toBeNull();
    expect(task(done, "남은 일").completedAt).not.toBeNull();
    const reopened = change(done, { kind: "complete", items: [projectRef(start, "송년회 준비")], done: false });
    expect(project(reopened, "송년회 준비").completedAt).toBeNull();
  });

  it.each(["할 일 먼저", "업무 먼저"])(
    "업무와 그 안의 반복 할 일을 함께 완료해도(%s) 다음 할 일이 생기지 않는다",
    (order) => {
      const made = run([newTask("주간 보고", { ...on(TODAY), projectId: project(work, "송년회 준비").id })], work);
      const { id } = task(made, "주간 보고");
      const start = run([{ type: "task.recur", id, recurrence: { kind: "daily", interval: 1, until: null } }], made);
      const items = [taskRef(start, "주간 보고"), projectRef(start, "송년회 준비")];
      const after = change(start, {
        kind: "complete",
        items: order === "할 일 먼저" ? items : [...items].reverse(),
        done: true,
      });
      expect(after.tasks).toHaveLength(start.tasks.length);
      expect(task(after, "주간 보고").completedAt).not.toBeNull();
    },
  );

  it("이미 완료한 것을 또 완료해도 완료한 시각이 바뀌지 않는다", () => {
    const done = change(work, { kind: "complete", items: [projectRef(work, "송년회 준비")], done: true });
    const later = ctx("2026-12-11T09:00:00");
    const again = apply(
      done,
      aiCommand(done, { kind: "complete", items: [projectRef(work, "송년회 준비")], done: true }, later),
      later,
    );
    expect(again).toEqual(done);
  });
});

describe("AI가 삭제하기", () => {
  it("휴지통으로 보낸다. 업무와 그 안의 할 일을 함께 골라도 업무를 복원하면 할 일도 돌아온다", () => {
    const start = run([newTask("남은 일", { projectId: project(work, "송년회 준비").id })], work);
    const after = change(start, {
      kind: "delete",
      items: [projectRef(start, "송년회 준비"), taskRef(start, "남은 일")],
    });
    expect(project(after, "송년회 준비").deletedAt).not.toBeNull();
    expect(task(after, "남은 일").deletedAt).not.toBeNull();
    const restored = run([{ type: "project.restore", id: project(after, "송년회 준비").id }], after);
    expect(task(restored, "남은 일").deletedAt).toBeNull();
  });

  it("이미 휴지통에 있는 것은 거절한다", () => {
    const ref = taskRef(work, "초대장 만들기");
    const trashed = change(work, { kind: "delete", items: [ref] });
    expect(rejectionOf(trashed, { kind: "delete", items: [ref] })).toEqual({
      problem: "not-found",
      what: "초대장 만들기",
    });
  });
});

describe("AI가 조회하기", () => {
  it("한눈에 보기는 오늘, 리스트, 태그, 진행 중인 업무를 준다", () => {
    const done = run([{ type: "project.create", name: "끝난 업무", areaId: null, start: null, due: TODAY }], tagged);
    const data = run([{ type: "project.complete", id: project(done, "끝난 업무").id }], done);
    const view = aiOverview(data, TODAY, NO_HOLIDAYS);
    expect(view.today).toBe(TODAY);
    expect(view.weekday).toBe("수");
    expect(view.areas).toEqual([{ id: data.areas[0].id, name: "사내 행사", start: null, due: null }]);
    expect(view.tags).toEqual([{ id: data.tags[0].id, name: "급함" }]);
    expect(view.projects.map((p) => p.name)).toEqual(["송년회 준비"]);
  });

  it("한눈에 보기의 리스트에는 기간이 있고, 완료하거나 삭제한 리스트는 빠진다", () => {
    const made = run(["송년회", "끝난 리스트", "지운 리스트"].map((name) => ({ type: "area.create", name }) as const));
    const [open, done, trashed] = made.areas.map((a) => a.id);
    const data = run(
      [
        { type: "area.update", id: open, patch: { due: "2026-12-30" } },
        { type: "area.complete", id: done },
        { type: "area.delete", id: trashed },
      ],
      made,
    );
    expect(aiOverview(data, TODAY, NO_HOLIDAYS).areas).toEqual([
      { id: open, name: "송년회", start: null, due: "2026-12-30" },
    ]);
  });

  it("이름이 맞거나 완료한 리스트가 있어도 할 일과 업무만 찾는다", () => {
    const data = run([{ type: "area.complete", id: work.areas[0].id }], work);
    expect(aiFind(data, { text: "사내 행사" }, TODAY, NO_HOLIDAYS)).toEqual({ items: [], more: 0 });
    expect(aiFind(data, { scope: { kind: "completed" } }, TODAY, NO_HOLIDAYS)).toEqual({ items: [], more: 0 });
  });

  it("마감이 없는 업무는 남은 기간을 비운다", () => {
    const data = run([{ type: "project.create", name: "언젠가", areaId: null, start: null, due: null }]);
    expect(itemIn(data, projectRef(data, "언젠가"))).toMatchObject({ due: null, remaining: null });
  });

  it("할 일에는 메모와 소속, 밀렸는지가 있고 짧은 메모는 전체를 준다", () => {
    const data = run([newTask("어제 일", { ...on("2026-12-08"), memo: "모임 주소 확인" })], work);
    const [item] = aiFind(data, { scope: { kind: "today" } }, TODAY, NO_HOLIDAYS).items;
    expect(item).toMatchObject({
      kind: "task",
      title: "어제 일",
      memo: "모임 주소 확인",
      slipped: true,
      done: false,
      project: null,
    });
    expect(item).not.toHaveProperty("memoLength");
  });

  it("목록의 긴 메모는 앞 300자와 전체 길이를 주고, 열어 보면 전체를 준다", () => {
    const memo = "😀".repeat(400);
    const data = run([newTask("긴 메모", { memo })]);
    const [listed] = aiFind(data, { scope: { kind: "inbox" } }, TODAY, NO_HOLIDAYS).items;
    expect(listed.memo).toBe("😀".repeat(300));
    expect(listed.memoLength).toBe(400);
    const opened = itemIn(data, taskRef(data, "긴 메모"));
    expect(opened.memo).toBe(memo);
    expect(opened).not.toHaveProperty("memoLength");
  });

  it("검색은 메모 안까지 찾고, 범위를 함께 주면 그 안에서만 찾는다. 리스트 범위에서는 그 업무의 할 일까지 찾는다", () => {
    const { id } = project(work, "송년회 준비");
    const data = run([newTask("문구 쓰기", { projectId: id, memo: "포스터 두 줄" })], work);
    const titles = (asked: Parameters<typeof aiFind>[1]) =>
      aiFind(data, asked, TODAY, NO_HOLIDAYS).items.map((i) => (i.kind === "task" ? i.title : i.name));
    expect(titles({ text: "포스터" })).toEqual(["초대장 만들기", "문구 쓰기"]);
    expect(titles({ text: "포스터", scope: { kind: "project", projectId: id } })).toEqual(["문구 쓰기"]);
    expect(titles({ text: "포스터", scope: { kind: "unclassified" } })).toEqual(["문구 쓰기"]);
  });

  it("완료 목록에서 찾으면 완료한 업무 안의 끝내지 않은 할 일은 나오지 않는다", () => {
    const made = run([newTask("보고서", { projectId: project(work, "송년회 준비").id })], work);
    const closed = change(made, { kind: "complete", items: [projectRef(made, "송년회 준비")], done: true });
    const data = change(closed, { kind: "complete", items: [taskRef(closed, "보고서")], done: false });
    expect(aiFind(data, { scope: { kind: "completed" }, text: "보고서" }, TODAY, NO_HOLIDAYS).items).toEqual([]);
  });

  it("50개까지 주고 남은 수를 알리며, 건너뛰어 이어서 볼 수 있다", () => {
    const data = run(Array.from({ length: 53 }, (_, i) => newTask(`일 ${i}`)));
    const first = aiFind(data, { scope: { kind: "inbox" } }, TODAY, NO_HOLIDAYS);
    expect(first.items).toHaveLength(50);
    expect(first.more).toBe(3);
    const rest = aiFind(data, { scope: { kind: "inbox" }, skip: 50 }, TODAY, NO_HOLIDAYS);
    expect(rest.items).toHaveLength(3);
    expect(rest.more).toBe(0);
  });

  it("휴지통에 있거나 없는 것을 열어 보려 하면 거절한다", () => {
    const ref = taskRef(work, "초대장 만들기");
    const trashed = change(work, { kind: "delete", items: [ref] });
    expect(() => itemIn(trashed, ref)).toThrow(new AiRejection("not-found", "초대장 만들기"));
    expect(() => itemIn(work, { kind: "project", id: "없는 것" })).toThrow(new AiRejection("not-found", "없는 것"));
  });

  it("없는 업무·리스트·태그의 범위는 빈 목록 대신 거절한다", () => {
    expect(() => aiFind(work, { scope: { kind: "project", projectId: "없는 업무" } }, TODAY, NO_HOLIDAYS)).toThrow(
      new AiRejection("not-found", "없는 업무"),
    );
  });
});

describe("AI에게 주는 답", () => {
  const answerTo = (data: Data, asked: AiChange) => aiReply(data, change(data, asked), asked);

  it("추가하거나 고친 것에는 이어서 고칠 수 있게 새 version을 준다", () => {
    const [added] = answerTo(work, { kind: "add", tasks: [{ title: "새 일", memo: "메모" }] });
    expect(added).toMatchObject({ did: "added", name: "새 일" });
    expect(added.version).toMatch(/./);
    const edit: AiChange = {
      kind: "update",
      tasks: [{ id: task(work, "초대장 만들기").id, version: versionOf(work, "초대장 만들기"), priority: "high" }],
    };
    expect(answerTo(work, edit)[0].version).toBe(versionOf(change(work, edit), "초대장 만들기"));
  });

  it("완료와 삭제의 답에는 version이 없어, 읽지 않은 메모를 그것으로 덮어쓸 수 없다", () => {
    const made = run(
      [newTask("안 읽은 일", { projectId: project(work, "송년회 준비").id, memo: "사용자 메모" })],
      work,
    );
    const items = [projectRef(made, "송년회 준비")];
    for (const asked of [{ kind: "complete", items, done: true } as const, { kind: "delete", items } as const]) {
      const answer = answerTo(made, asked);
      expect(answer.map((c) => c.name)).toEqual(["송년회 준비", "안 읽은 일"]);
      expect(answer.filter((c) => c.version !== undefined)).toEqual([]);
    }
  });
});

describe("AI가 바꾼 것 요약과 되돌리기", () => {
  let data: Data;
  let marks: AiMarks;
  const did = () => describeMarks(data, marks).map((c) => [c.did, c.name]);
  const ai = (asked: AiChange) => {
    const before = data;
    data = change(data, asked);
    marks = markAiChanges(marks, before, data);
  };
  const user = (commands: Command[]) => {
    data = run(commands, data);
  };
  const revert = () => {
    const { command, kept } = aiRevert(data, marks);
    if (command) data = apply(data, command, ctx());
    expect(dataProblem(data)).toBeNull();
    return kept;
  };
  const start = (commands: Command[]) => {
    data = run(commands, work);
    marks = NO_MARKS;
    return data;
  };

  it("추가·수정·완료·삭제로 나눠 주고, 되돌리면 처음과 같다", () => {
    const before = start([newTask("고칠 일"), newTask("끝낼 일"), newTask("지울 일")]);
    ai({ kind: "add", tasks: [{ title: "새 일" }] });
    ai({
      kind: "update",
      tasks: [{ id: task(data, "고칠 일").id, version: versionOf(data, "고칠 일"), priority: "high" }],
    });
    ai({ kind: "complete", items: [taskRef(data, "끝낼 일")], done: true });
    ai({ kind: "delete", items: [taskRef(data, "지울 일")] });
    expect(did()).toEqual([
      ["added", "새 일"],
      ["edited", "고칠 일"],
      ["completed", "끝낼 일"],
      ["deleted", "지울 일"],
    ]);
    expect(revert()).toEqual([]);
    expect(data).toEqual(before);
  });

  it("반복 할 일을 완료해 생긴 다음 할 일은 세지 않지만 함께 되돌린다", () => {
    start([newTask("주간 보고", { ...on(TODAY) })]);
    const { id } = task(data, "주간 보고");
    user([{ type: "task.recur", id, recurrence: { kind: "daily", interval: 1, until: null } }]);
    const before = data;
    ai({ kind: "complete", items: [{ kind: "task", id }], done: true });
    expect(data.tasks).toHaveLength(before.tasks.length + 1);
    expect(did()).toEqual([["completed", "주간 보고"]]);
    revert();
    expect(data).toEqual(before);
  });

  it("추가한 것을 이어서 고치면 추가 하나로, 이어서 삭제하면 삭제로 센다", () => {
    start([]);
    ai({ kind: "add", tasks: [{ title: "새 일" }, { title: "잘못 넣은 일" }] });
    ai({
      kind: "update",
      tasks: [{ id: task(data, "새 일").id, version: versionOf(data, "새 일"), title: "새 이름" }],
    });
    ai({ kind: "delete", items: [taskRef(data, "잘못 넣은 일")] });
    expect(did()).toEqual([
      ["added", "새 이름"],
      ["deleted", "잘못 넣은 일"],
    ]);
    revert();
    expect(data).toEqual(work);
  });

  it("50번 넘게 나눠 바꿔도 모두 되돌린다", () => {
    start([]);
    for (let i = 0; i < 60; i++) ai({ kind: "add", tasks: [{ title: `일 ${i}` }] });
    revert();
    expect(data).toEqual(work);
  });

  it("그 사이 사용자가 바꾼 다른 것은 그대로 두고 AI가 바꾼 것만 되돌린다", () => {
    start([newTask("내 일")]);
    ai({ kind: "add", tasks: [{ title: "AI가 넣은 일" }] });
    user([{ type: "task.update", id: task(data, "내 일").id, patch: { memo: "쓰던 글" } }]);
    expect(revert()).toEqual([]);
    expect(data.tasks.some((t) => t.title === "AI가 넣은 일")).toBe(false);
    expect(task(data, "내 일").memo).toBe("쓰던 글");
  });

  it("AI가 바꾼 뒤 사용자가 직접 고친 것은 되돌리지 않고 알려 준다", () => {
    start([]);
    ai({ kind: "add", tasks: [{ title: "그대로인 일" }, { title: "손댄 일" }] });
    user([{ type: "task.update", id: task(data, "손댄 일").id, patch: { memo: "내가 쓴 메모" } }]);
    expect(revert().map((c) => c.name)).toEqual(["손댄 일"]);
    expect(data.tasks.some((t) => t.title === "그대로인 일")).toBe(false);
    expect(task(data, "손댄 일").memo).toBe("내가 쓴 메모");
  });

  it("AI가 만든 업무에 사용자가 할 일을 넣었으면 그 업무를 남긴다", () => {
    start([]);
    ai({ kind: "add", projects: [{ name: "AI 업무", due: "2026-12-30", tasks: [{ title: "AI 할 일" }] }] });
    user([newTask("내가 넣은 일", { projectId: project(data, "AI 업무").id })]);
    expect(revert().map((c) => c.name)).toEqual(["AI 업무"]);
    expect(task(data, "내가 넣은 일").projectId).toBe(project(data, "AI 업무").id);
    expect(data.tasks.some((t) => t.title === "AI 할 일")).toBe(false);
  });

  it("되돌릴 자리가 그 사이 없어졌으면 기본함과 미분류로 되돌리고, 없어진 태그는 뺀다", () => {
    start([newTask("옮긴 일", { projectId: project(work, "송년회 준비").id })]);
    const { id } = task(data, "옮긴 일");
    const projectId = project(data, "송년회 준비").id;
    user([
      { type: "task.tag", id, name: "급함" },
      { type: "project.update", id: projectId, patch: { areaId: data.areas[0].id } },
      { type: "project.create", name: "다른 업무", areaId: data.areas[0].id, start: null, due: TODAY },
    ]);
    const other = project(data, "다른 업무");
    ai({
      kind: "update",
      projects: [{ id: other.id, version: itemIn(data, { kind: "project", id: other.id }).version, areaId: null }],
      tasks: [{ id, version: versionOf(data, "옮긴 일"), projectId: null, removeTagIds: [data.tags[0].id] }],
    });
    user([
      { type: "project.delete", id: projectId },
      { type: "tag.delete", id: data.tags[0].id },
      { type: "area.delete", id: data.areas[0].id },
    ]);
    expect(revert()).toEqual([]);
    expect(task(data, "옮긴 일")).toMatchObject({ projectId: null, tagIds: [], deletedAt: null });
    expect(project(data, "다른 업무").areaId).toBeNull();
  });

  describe("완료한 리스트에 든 업무", () => {
    const areaOf = () => data.areas[0];
    const inArea = () => {
      const projectId = project(work, "송년회 준비").id;
      start([{ type: "project.update", id: projectId, patch: { areaId: work.areas[0].id } }]);
      return projectId;
    };
    const reopenedByAi = () => {
      const projectId = inArea();
      user([{ type: "area.complete", id: areaOf().id }]);
      const before = data;
      ai({ kind: "complete", items: [{ kind: "project", id: projectId }], done: false });
      expect(areaOf().completedAt).toBeNull();
      return before;
    };

    it("AI가 되돌리면 리스트도 되돌아가지만 업무만 세고, 실행 취소하면 리스트도 다시 완료된다", () => {
      const before = reopenedByAi();
      expect(did()).toEqual([["edited", "송년회 준비"]]);
      expect(revert()).toEqual([]);
      expect(data).toEqual(before);
    });

    it("그 사이 사용자가 리스트에 새 업무를 넣었으면, 실행 취소해도 리스트는 진행 중으로 남아 새 업무가 숨지 않는다", () => {
      reopenedByAi();
      user([{ type: "project.create", name: "내 업무", areaId: areaOf().id, start: null, due: null }]);
      revert();
      expect(project(data, "송년회 준비").completedAt).not.toBeNull();
      expect(project(data, "내 업무").completedAt).toBeNull();
      expect(areaOf().completedAt).toBeNull();
    });

    it("AI가 완료한 업무의 리스트를 사용자가 완료했어도, 실행 취소하면 리스트도 진행 중이 되어 업무가 숨지 않는다", () => {
      const projectId = inArea();
      ai({ kind: "complete", items: [{ kind: "project", id: projectId }], done: true });
      user([{ type: "area.complete", id: areaOf().id }]);
      expect(revert()).toEqual([]);
      expect(project(data, "송년회 준비").completedAt).toBeNull();
      expect(areaOf().completedAt).toBeNull();
    });
  });

  it("AI가 이어서 바꾼 것을 사용자가 ⌘Z로 일부만 되돌렸어도 나머지를 되돌린다", () => {
    const before = start([]);
    ai({ kind: "add", tasks: [{ title: "AI가 넣은 일" }] });
    const added = data;
    const { id } = task(data, "AI가 넣은 일");
    ai({ kind: "update", tasks: [{ id, version: versionOf(data, "AI가 넣은 일"), priority: "high" }] });
    data = added;
    expect(revert()).toEqual([]);
    expect(data).toEqual(before);
  });

  it("AI가 풀었던 완료를 사용자가 ⌘Z로 되살린 뒤 AI가 삭제했어도, 완료하기 전으로 되돌린다", () => {
    const before = start([]);
    const items = [taskRef(data, "초대장 만들기")];
    ai({ kind: "complete", items, done: true });
    const completed = data;
    ai({ kind: "complete", items, done: false });
    expect(did()).toEqual([]);
    data = completed;
    ai({ kind: "delete", items });
    expect(revert()).toEqual([]);
    expect(data).toEqual(before);
  });

  it("사용자가 ⌘Z로 없앤 것은, AI가 또 바꿨을 때 세지 않는다", () => {
    start([]);
    ai({ kind: "add", tasks: [{ title: "하나" }] });
    const first = data;
    ai({ kind: "add", tasks: [{ title: "둘" }] });
    data = first;
    ai({ kind: "add", tasks: [{ title: "셋" }] });
    expect(did()).toEqual([
      ["added", "하나"],
      ["added", "셋"],
    ]);
  });

  describe("AI가 반복 할 일을 완료한 뒤", () => {
    const finish = () => {
      start([newTask("주간 보고", { ...on(TODAY) })]);
      const { id } = task(data, "주간 보고");
      user([{ type: "task.recur", id, recurrence: { kind: "daily", interval: 1, until: null } }]);
      const before = data;
      ai({ kind: "complete", items: [{ kind: "task", id }], done: true });
      const next = data.tasks[data.tasks.length - 1];
      return { id, next, before };
    };
    const open = () => data.tasks.filter((t) => t.title === "주간 보고" && t.completedAt === null);

    it("완료한 할 일에 사용자가 메모를 남겼으면, 다음 할 일도 남겨 반복이 끊기지 않는다", () => {
      const { id, next } = finish();
      user([{ type: "task.update", id, patch: { memo: "결과 공유함" } }]);
      expect(revert().map((c) => c.name)).toEqual(["주간 보고"]);
      expect(open()).toEqual([next]);
    });

    it("다음 할 일을 사용자가 고쳤으면 완료도 되돌리지 않아, 같은 반복이 둘이 되지 않는다", () => {
      const { next } = finish();
      user([{ type: "task.update", id: next.id, patch: { memo: "내가 쓴 메모" } }]);
      expect(revert().map((c) => c.name)).toEqual(["주간 보고"]);
      expect(open().map((t) => t.memo)).toEqual(["내가 쓴 메모"]);
    });

    it("다음 할 일까지 이어서 완료했어도 처음으로 돌아간다", () => {
      const { next, before } = finish();
      ai({ kind: "complete", items: [{ kind: "task", id: next.id }], done: true });
      expect(revert()).toEqual([]);
      expect(data).toEqual(before);
    });
  });

  it("AI가 만든 업무에 사용자가 할 일을 넣은 뒤 AI가 그 업무를 삭제했으면, 업무를 만든 그대로 살려 할 일을 지킨다", () => {
    start([]);
    ai({ kind: "add", projects: [{ name: "AI 업무", due: "2026-12-30" }] });
    const { id } = project(data, "AI 업무");
    user([newTask("내 일", { projectId: id })]);
    ai({ kind: "delete", items: [{ kind: "project", id }] });
    expect(revert().map((c) => c.name)).toEqual(["AI 업무"]);
    expect(project(data, "AI 업무").deletedAt).toBeNull();
    expect(task(data, "내 일")).toMatchObject({ projectId: id, deletedAt: null });
  });

  it("사용자가 ⌘Z로 이미 되돌렸으면 남은 것이 없다고 본다", () => {
    const before = start([newTask("고칠 일")]);
    const edit = { id: task(data, "고칠 일").id, version: versionOf(data, "고칠 일"), title: "고친 일" };
    ai({ kind: "update", tasks: [edit] });
    ai({ kind: "add", tasks: [{ title: "새 일" }] });
    expect(isReverted(data, marks)).toBe(false);
    expect(isReverted(before, marks)).toBe(true);
  });
});
