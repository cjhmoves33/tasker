import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Data, emptyData } from "../../shared/domain";
import { createPersistence } from "./index";

let dir: string;
let picked: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasker-persistence-"));
  picked = mkdtempSync(join(tmpdir(), "tasker-picked-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(picked, { recursive: true, force: true });
});

const at = (iso: string) => () => new Date(iso);
const blockWithFolder = (path: string) => mkdirSync(path);
const sample = (name: string): Data => ({
  ...emptyData(),
  areas: [
    {
      id: "a1",
      name,
      start: null,
      due: null,
      memo: "",
      completedAt: null,
      createdAt: "2026-12-09T10:00:00",
      deletedAt: null,
    },
  ],
});

describe("저장", () => {
  it("처음 열면 빈 데이터를 읽는다", () => {
    expect(createPersistence({ dir, now: at("2026-12-09T10:00:00") }).load()).toEqual(emptyData());
  });

  it("저장한 데이터를 다시 읽을 수 있고, 임시 파일을 남기지 않는다", () => {
    const store = createPersistence({ dir, now: at("2026-12-09T10:00:00") });
    store.save(sample("샵바이"));

    expect(createPersistence({ dir, now: at("2026-12-09T11:00:00") }).load()).toEqual(sample("샵바이"));
    expect(readdirSync(dir).sort()).toEqual(["data.json"]);
  });
  it("그날 처음 덮어쓸 때 덮어쓰기 직전 파일을 그날 날짜로 백업한다", () => {
    createPersistence({ dir, now: at("2026-12-09T09:00:00") }).save(sample("A"));
    createPersistence({ dir, now: at("2026-12-09T10:00:00") }).save(sample("B"));
    createPersistence({ dir, now: at("2026-12-09T18:00:00") }).save(sample("B2"));
    createPersistence({ dir, now: at("2026-12-10T09:00:00") }).save(sample("C"));

    const backups = join(dir, "backups");
    expect(readdirSync(backups).sort()).toEqual(["data-2026-12-09.json", "data-2026-12-10.json"]);
    expect(JSON.parse(readFileSync(join(backups, "data-2026-12-09.json"), "utf8"))).toEqual(sample("A"));
    expect(JSON.parse(readFileSync(join(backups, "data-2026-12-10.json"), "utf8"))).toEqual(sample("B2"));
  });

  it("백업은 최근 7일치만 남긴다", () => {
    for (let day = 1; day <= 10; day++) {
      const d = String(day).padStart(2, "0");
      createPersistence({ dir, now: at(`2026-12-${d}T09:00:00`) }).save(sample(`day${d}`));
    }
    expect(readdirSync(join(dir, "backups")).sort()).toEqual([
      "data-2026-12-04.json",
      "data-2026-12-05.json",
      "data-2026-12-06.json",
      "data-2026-12-07.json",
      "data-2026-12-08.json",
      "data-2026-12-09.json",
      "data-2026-12-10.json",
    ]);
  });

  it("형식이 맞지 않는 데이터는 저장하지 않고 기존 파일을 그대로 둔다", () => {
    const store = createPersistence({ dir, now: at("2026-12-09T10:00:00") });
    store.save(sample("원래 데이터"));

    expect(() => store.save({})).toThrow(/^저장할 데이터의 형식이 올바르지 않습니다$/);
    expect(() => store.save(V1)).toThrow(/^저장할 데이터의 형식이 올바르지 않습니다$/);
    expect(() => store.save({ version: 3, areas: [], projects: [], tasks: [] })).toThrow(
      /^저장할 데이터의 형식이 올바르지 않습니다$/,
    );
    expect(createPersistence({ dir, now: at("2026-12-09T11:00:00") }).load()).toEqual(sample("원래 데이터"));
  });
});

describe("깨진 파일 복구", () => {
  it("파일이 깨졌으면 옆으로 치워 두고 가장 최근 백업을 읽는다", () => {
    createPersistence({ dir, now: at("2026-12-08T09:00:00") }).save(sample("A"));
    createPersistence({ dir, now: at("2026-12-08T10:00:00") }).save(sample("B"));
    createPersistence({ dir, now: at("2026-12-09T09:00:00") }).save(sample("C"));
    writeFileSync(join(dir, "data.json"), '{"version":1,"areas":[');

    const loaded = createPersistence({ dir, now: at("2026-12-09T12:34:56") }).load();

    expect(loaded).toEqual(sample("B"));
    expect(readdirSync(dir).sort()).toEqual(["backups", "data.corrupt-20261209-123456.json", "data.json"]);
  });

  it("읽어 온 백업은 바로 data.json으로 써 둔다. 저장 없이 꺼도 다음에 같은 데이터로 연다", () => {
    mkdirSync(join(dir, "backups"));
    writeFileSync(join(dir, "backups", "data-2026-12-08.json"), JSON.stringify(sample("B")));
    writeFileSync(join(dir, "data.json"), "not json");

    createPersistence({ dir, now: at("2026-12-09T12:00:00") }).load();

    expect(createPersistence({ dir, now: at("2026-12-09T13:00:00") }).load()).toEqual(sample("B"));
  });

  it("백업을 data.json으로 쓰다 실패해도 data.json이 제자리에 남아, 다음에 열 때 다시 백업을 읽는다", () => {
    mkdirSync(join(dir, "backups"));
    writeFileSync(join(dir, "backups", "data-2026-12-08.json"), JSON.stringify(sample("B")));
    writeFileSync(join(dir, "data.json"), "not json");
    blockWithFolder(join(dir, "data.json.tmp"));

    expect(() => createPersistence({ dir, now: at("2026-12-09T12:00:00") }).load()).toThrow(
      /^EISDIR: .*\/data\.json\.tmp'$/,
    );
    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe("not json");

    rmSync(join(dir, "data.json.tmp"), { recursive: true });
    expect(createPersistence({ dir, now: at("2026-12-09T13:00:00") }).load()).toEqual(sample("B"));
  });

  it("백업도 없으면 빈 데이터로 시작하고 깨진 파일은 남겨 둔다", () => {
    writeFileSync(join(dir, "data.json"), "not json");

    expect(createPersistence({ dir, now: at("2026-12-09T12:00:00") }).load()).toEqual(emptyData());
    expect(readdirSync(dir)).toEqual(["data.corrupt-20261209-120000.json"]);
  });

  it("백업을 읽다 실패하면 깨진 파일을 치우지 않는다. 다시 열어도 같은 실패가 나고 빈 화면으로 넘어가지 않는다", () => {
    mkdirSync(join(dir, "backups"));
    const backup = join(dir, "backups", "data-2026-12-08.json");
    writeFileSync(backup, JSON.stringify(sample("B")));
    writeFileSync(join(dir, "data.json"), "not json");
    chmodSync(backup, 0o000);
    try {
      expect(() => createPersistence({ dir, now: at("2026-12-09T12:00:00") }).load()).toThrow(
        /^EACCES: .*\/backups\/data-2026-12-08\.json'$/,
      );
      expect(readdirSync(dir).sort()).toEqual(["backups", "data.json"]);
    } finally {
      chmodSync(backup, 0o644);
    }
  });

  it("JSON이어도 형식이 다르면 깨진 파일로 본다", () => {
    writeFileSync(join(dir, "data.json"), JSON.stringify({ hello: "world" }));

    expect(createPersistence({ dir, now: at("2026-12-09T12:00:00") }).load()).toEqual(emptyData());
  });
});

const V1 = {
  version: 1,
  areas: [{ id: "a1", name: "샵바이", createdAt: "2026-12-01T09:00:00" }],
  projects: [
    {
      id: "p1",
      name: "결제 페이지 리뉴얼",
      areaId: "a1",
      start: "2026-12-01",
      due: "2026-12-18",
      memo: "## 배경",
      completedAt: null,
      createdAt: "2026-12-01T09:00:00",
    },
  ],
  tasks: [
    {
      id: "t1",
      title: "시안 검토",
      projectId: "p1",
      scheduled: "2026-12-09",
      time: "14:00",
      memo: "",
      completedAt: null,
      createdAt: "2026-12-01T09:00:00",
    },
    {
      id: "t2",
      title: "주간 보고",
      projectId: null,
      scheduled: null,
      time: null,
      memo: "",
      completedAt: "2026-12-08T18:00:00",
      createdAt: "2026-12-02T09:00:00",
    },
  ],
};

const V1_AS_V3: Data = {
  version: 3,
  areas: [
    {
      id: "a1",
      name: "샵바이",
      start: null,
      due: null,
      memo: "",
      completedAt: null,
      createdAt: "2026-12-01T09:00:00",
      deletedAt: null,
    },
  ],
  projects: [
    {
      id: "p1",
      name: "결제 페이지 리뉴얼",
      areaId: "a1",
      start: "2026-12-01",
      due: "2026-12-18",
      memo: "## 배경",
      completedAt: null,
      createdAt: "2026-12-01T09:00:00",
      deletedAt: null,
      deletedWithArea: false,
    },
  ],
  tasks: [
    {
      id: "t1",
      title: "시안 검토",
      projectId: "p1",
      start: "2026-12-09",
      due: "2026-12-09",
      time: "14:00",
      memo: "",
      completedAt: null,
      createdAt: "2026-12-01T09:00:00",
      priority: "none",
      tagIds: [],
      recurrence: null,
      deletedAt: null,
      deletedWithProject: false,
    },
    {
      id: "t2",
      title: "주간 보고",
      projectId: null,
      start: null,
      due: null,
      time: null,
      memo: "",
      completedAt: "2026-12-08T18:00:00",
      createdAt: "2026-12-02T09:00:00",
      priority: "none",
      tagIds: [],
      recurrence: null,
      deletedAt: null,
      deletedWithProject: false,
    },
  ],
  tags: [],
  daysOff: { added: [], removed: [] },
};

const V2 = {
  ...V1,
  version: 2,
  projects: [{ ...V1.projects[0], deletedAt: "2026-12-08T19:00:00" }],
  tasks: [
    {
      ...V1.tasks[0],
      priority: "high",
      tagIds: ["g1"],
      recurrence: { kind: "weekly", interval: 2, weekdays: [1, 3], until: "2027-03-31" },
      deletedAt: "2026-12-08T19:00:00",
      deletedWithProject: true,
    },
  ],
  tags: [{ id: "g1", name: "회의" }],
  daysOff: { added: ["2026-12-24"], removed: ["2026-12-25"] },
};

describe("옛 데이터 옮기기", () => {
  it("버전 1 파일을 읽으면 버전 3으로 옮겨 돌려주고, 옮기기 전 파일을 data.v1.json으로 남긴다. data.json은 첫 저장 때까지 그대로다", () => {
    const v1Text = JSON.stringify(V1, null, 2);
    writeFileSync(join(dir, "data.json"), v1Text);

    const loaded = createPersistence({ dir, now: at("2026-12-09T10:00:00") }).load();

    expect(loaded).toEqual(V1_AS_V3);
    expect(readdirSync(dir).sort()).toEqual(["data.json", "data.v1.json"]);
    expect(readFileSync(join(dir, "data.v1.json"), "utf8")).toBe(v1Text);
    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(v1Text);
  });

  it("버전 2 파일을 읽으면 예정일을 하루짜리 기간으로, 리스트를 날짜 없이 옮기고, 옮기기 전 파일을 data.v2.json으로 남긴다", () => {
    const v2Text = JSON.stringify(V2);
    writeFileSync(join(dir, "data.json"), v2Text);

    expect(createPersistence({ dir, now: at("2026-12-09T10:00:00") }).load()).toEqual({
      ...V1_AS_V3,
      projects: [{ ...V1_AS_V3.projects[0], deletedAt: "2026-12-08T19:00:00" }],
      tasks: [
        {
          ...V1_AS_V3.tasks[0],
          start: "2026-12-09",
          due: "2026-12-09",
          time: "14:00",
          priority: "high",
          tagIds: ["g1"],
          recurrence: { kind: "weekly", interval: 2, weekdays: [1, 3], until: "2027-03-31" },
          deletedAt: "2026-12-08T19:00:00",
          deletedWithProject: true,
        },
      ],
      tags: [{ id: "g1", name: "회의" }],
      daysOff: { added: ["2026-12-24"], removed: ["2026-12-25"] },
    });
    expect(readdirSync(dir).sort()).toEqual(["data.json", "data.v2.json"]);
    expect(readFileSync(join(dir, "data.v2.json"), "utf8")).toBe(v2Text);
  });

  it("버전 3 파일은 그대로 읽고 사본을 만들지 않는다", () => {
    const v3: Data = {
      ...V1_AS_V3,
      areas: [{ ...V1_AS_V3.areas[0], start: "2026-12-01", due: null, memo: "배경" }],
      tasks: [{ ...V1_AS_V3.tasks[0], due: "2026-12-11", time: null }],
    };
    writeFileSync(join(dir, "data.json"), JSON.stringify(v3));

    expect(createPersistence({ dir, now: at("2026-12-09T10:00:00") }).load()).toEqual(v3);
    expect(readdirSync(dir)).toEqual(["data.json"]);
  });

  it("파일이 깨졌고 가장 최근 백업이 버전 1이면, 그 백업을 옮겨 읽고 사본을 남긴다. 옮긴 데이터를 data.json에 써 두어 다시 켜도 같다", () => {
    mkdirSync(join(dir, "backups"));
    const v1Text = JSON.stringify(V1);
    writeFileSync(join(dir, "backups", "data-2026-12-07.json"), JSON.stringify({ ...V1, areas: [] }));
    writeFileSync(join(dir, "backups", "data-2026-12-08.json"), v1Text);
    writeFileSync(join(dir, "data.json"), '{"version":2,"areas":[');

    const loaded = createPersistence({ dir, now: at("2026-12-09T12:34:56") }).load();

    expect(loaded).toEqual(V1_AS_V3);
    expect(readdirSync(dir).sort()).toEqual([
      "backups",
      "data.corrupt-20261209-123456.json",
      "data.json",
      "data.v1.json",
    ]);
    expect(readFileSync(join(dir, "data.v1.json"), "utf8")).toBe(v1Text);
    expect(createPersistence({ dir, now: at("2026-12-09T13:00:00") }).load()).toEqual(V1_AS_V3);
  });

  it("사본을 못 남기면 옮기지 않고 불러오기를 실패로 돌린다. 원래 파일은 그대로 둔다", () => {
    const v1Text = JSON.stringify(V1);
    writeFileSync(join(dir, "data.json"), v1Text);
    chmodSync(dir, 0o555);
    try {
      expect(() => createPersistence({ dir, now: at("2026-12-09T10:00:00") }).load()).toThrow(
        /^EACCES: .*\/data\.v1\.json'$/,
      );
      expect(readdirSync(dir)).toEqual(["data.json"]);
      expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(v1Text);
    } finally {
      chmodSync(dir, 0o755);
    }
  });

  it("사본이 이미 있으면 처음 사본을 덮어쓰지 않는다", () => {
    writeFileSync(join(dir, "data.v1.json"), "처음 사본");
    writeFileSync(join(dir, "data.json"), JSON.stringify(V1));

    expect(createPersistence({ dir, now: at("2026-12-09T10:00:00") }).load()).toEqual(V1_AS_V3);
    expect(readFileSync(join(dir, "data.v1.json"), "utf8")).toBe("처음 사본");
  });

  it("옮긴 데이터를 저장하면 버전 3 파일이 되고, 다음에는 옮기지 않고 그대로 읽는다", () => {
    writeFileSync(join(dir, "data.json"), JSON.stringify(V1));
    const store = createPersistence({ dir, now: at("2026-12-09T10:00:00") });
    store.save(store.load());
    rmSync(join(dir, "data.v1.json"));

    expect(createPersistence({ dir, now: at("2026-12-09T11:00:00") }).load()).toEqual(V1_AS_V3);
    expect(readdirSync(dir).sort()).toEqual(["backups", "data.json"]);
  });
});

describe("내보내기와 가져오기", () => {
  it("내보낸 파일을 다시 가져오면 같은 데이터다. 고른 폴더에 임시 파일을 남기지 않는다", () => {
    const store = createPersistence({ dir, now: at("2026-12-11T10:00:00") });
    const file = join(picked, "Tasker 백업 2026-12-11.json");

    store.exportTo(file, sample("샵바이"));

    expect(store.readImport(file)).toEqual(sample("샵바이"));
    expect(readdirSync(picked)).toEqual(["Tasker 백업 2026-12-11.json"]);
  });

  it("버전 1 백업을 가져오면 버전 3으로 옮겨 읽는다. 고른 파일은 그대로고 데이터 보관 폴더에 사본(data.v1.json)도 만들지 않는다", () => {
    const v1Text = JSON.stringify(V1, null, 2);
    const file = join(picked, "v1 백업.json");
    writeFileSync(file, v1Text);

    expect(createPersistence({ dir, now: at("2026-12-11T10:00:00") }).readImport(file)).toEqual(V1_AS_V3);
    expect(readFileSync(file, "utf8")).toBe(v1Text);
    expect(readdirSync(picked)).toEqual(["v1 백업.json"]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("망가졌거나 형식이 다르거나 읽을 수 없는 파일은 이유를 담아 거부한다. 데이터 파일과 고른 파일은 그대로고, 이유에 경로가 없다", () => {
    const store = createPersistence({ dir, now: at("2026-12-11T10:00:00") });
    store.save(sample("지금 데이터"));
    const before = readFileSync(join(dir, "data.json"), "utf8");
    const broken = join(picked, "깨진 파일.json");
    const other = join(picked, "다른 앱.json");
    const locked = join(picked, "읽기 금지.json");
    writeFileSync(broken, '{"version":2,"areas":[');
    writeFileSync(other, JSON.stringify({ version: 2, items: [] }));
    writeFileSync(locked, JSON.stringify(sample("잠긴 백업")));
    chmodSync(locked, 0o000);

    const reasonOf = (file: string): string => {
      try {
        store.readImport(file);
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
      throw new Error("거부하지 않았다");
    };
    try {
      expect(reasonOf(broken)).toContain("깨졌");
      expect(reasonOf(other)).toContain("Tasker 백업 파일이 아닙니다");
      expect(reasonOf(locked)).toBe("이 파일을 읽을 권한이 없습니다. 파일 권한을 확인하세요(EACCES)");
      expect(reasonOf(join(picked, "없는 파일.json"))).toBe("파일을 읽지 못했습니다(ENOENT)");
      for (const file of [broken, other, locked]) expect(reasonOf(file)).not.toContain(picked);
    } finally {
      chmodSync(locked, 0o644);
    }

    expect(readFileSync(broken, "utf8")).toBe('{"version":2,"areas":[');
    expect(JSON.parse(readFileSync(other, "utf8"))).toEqual({ version: 2, items: [] });
    expect(readdirSync(picked).sort()).toEqual(["깨진 파일.json", "다른 앱.json", "읽기 금지.json"]);
    expect(readdirSync(dir)).toEqual(["data.json"]);
    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(before);
  });

  it("가져오면 지금 데이터를 데이터 보관 폴더에 날짜·시각을 붙인 사본으로 남기고, 가져온 데이터로 바꿔 저장한다. 그 사본을 다시 가져오면 되돌아간다", () => {
    createPersistence({ dir, now: at("2026-12-11T09:00:00") }).save(sample("저장된 데이터"));
    const store = createPersistence({ dir, now: at("2026-12-11T14:30:05") });

    store.importData(sample("화면의 데이터"), sample("가져온 데이터"));

    expect(createPersistence({ dir, now: at("2026-12-11T15:00:00") }).load()).toEqual(sample("가져온 데이터"));
    const copy = join(dir, "data.before-import-20261211-143005.json");
    expect(readdirSync(dir).sort()).toEqual(["backups", "data.before-import-20261211-143005.json", "data.json"]);
    expect(store.readImport(copy)).toEqual(sample("화면의 데이터"));

    const later = createPersistence({ dir, now: at("2026-12-11T16:00:00") });
    later.importData(later.load(), later.readImport(copy));
    expect(createPersistence({ dir, now: at("2026-12-11T16:01:00") }).load()).toEqual(sample("화면의 데이터"));
  });

  it("가져오기 전 사본은 백업 7일치 정리에 지워지지 않는다", () => {
    createPersistence({ dir, now: at("2026-12-01T09:00:00") }).importData(sample("A"), sample("B"));
    for (let day = 2; day <= 10; day++) {
      const d = String(day).padStart(2, "0");
      createPersistence({ dir, now: at(`2026-12-${d}T09:00:00`) }).save(sample(`day${d}`));
    }

    expect(readdirSync(dir)).toContain("data.before-import-20261201-090000.json");
    expect(readdirSync(join(dir, "backups"))).toHaveLength(7);
  });

  it("사본을 못 만들면 가져오지 않는다. 데이터 파일은 그대로고, 이유에 경로가 없다", () => {
    createPersistence({ dir, now: at("2026-12-11T09:00:00") }).save(sample("저장된 데이터"));
    const before = readFileSync(join(dir, "data.json"), "utf8");
    blockWithFolder(join(dir, "data.before-import-20261211-143005.json"));

    expect(() =>
      createPersistence({ dir, now: at("2026-12-11T14:30:05") }).importData(
        sample("화면의 데이터"),
        sample("가져온 데이터"),
      ),
    ).toThrow(/^지금 데이터의 사본을 만들지 못했습니다\(EEXIST\)$/);
    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(before);
    expect(readdirSync(dir).sort()).toEqual(["data.before-import-20261211-143005.json", "data.json"]);
  });

  it("데이터 보관 폴더에 쓸 권한이 없으면 가져오지 않고 고치는 법을 알린다", () => {
    createPersistence({ dir, now: at("2026-12-11T09:00:00") }).save(sample("저장된 데이터"));
    const before = readFileSync(join(dir, "data.json"), "utf8");
    chmodSync(dir, 0o555);
    try {
      expect(() =>
        createPersistence({ dir, now: at("2026-12-11T14:30:05") }).importData(
          sample("화면의 데이터"),
          sample("가져온 데이터"),
        ),
      ).toThrow(/^데이터 보관 폴더에 쓸 수 없습니다\. 폴더 권한을 확인하세요\(EACCES\)$/);
    } finally {
      chmodSync(dir, 0o755);
    }

    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(before);
  });

  it("형식이 틀린 데이터는 내보내지도 가져오지도 않는다. 지금 데이터가 틀렸으면 쓸모없는 사본으로 가져오지 않는다", () => {
    const store = createPersistence({ dir, now: at("2026-12-11T14:30:05") });
    store.save(sample("저장된 데이터"));
    const before = readFileSync(join(dir, "data.json"), "utf8");
    const broken = { version: 2, areas: [] };

    expect(() => store.exportTo(join(picked, "백업.json"), broken)).toThrow(
      /^내보낼 데이터의 형식이 올바르지 않습니다$/,
    );
    expect(() => store.importData(broken, sample("가져온 데이터"))).toThrow(
      /^가져올 데이터의 형식이 올바르지 않습니다$/,
    );
    expect(() => store.importData(sample("화면의 데이터"), broken)).toThrow(
      /^가져올 데이터의 형식이 올바르지 않습니다$/,
    );

    expect(readdirSync(picked)).toEqual([]);
    expect(readdirSync(dir)).toEqual(["data.json"]);
    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(before);
  });

  it("내보낼 폴더에 쓸 권한이 없으면 고치는 법을 알린다. 이유에 경로가 없고 코드는 남긴다", () => {
    chmodSync(picked, 0o555);
    try {
      expect(() =>
        createPersistence({ dir, now: at("2026-12-11T10:00:00") }).exportTo(join(picked, "백업.json"), sample("A")),
      ).toThrow(/^이 폴더에 쓸 수 없습니다\. 폴더 권한을 확인하거나 다른 폴더를 고르세요\(EACCES\)$/);
    } finally {
      chmodSync(picked, 0o755);
    }
  });
});

describe("가져오기의 형식 확인", () => {
  const full = (): Data => ({
    version: 3,
    areas: [...V1_AS_V3.areas],
    projects: [
      { ...V1_AS_V3.projects[0] },
      {
        id: "p2",
        name: "미분류 업무",
        areaId: null,
        start: null,
        due: "2026-12-31",
        memo: "",
        completedAt: "2026-12-10T18:00:00",
        createdAt: "2026-12-01T09:00:00",
        deletedAt: "2026-12-10T19:00:00",
        deletedWithArea: false,
      },
    ],
    tasks: [
      {
        ...V1_AS_V3.tasks[0],
        priority: "high",
        tagIds: ["g1"],
        recurrence: { kind: "weekly", interval: 2, weekdays: [1, 3], until: "2027-03-31" },
      },
      { ...V1_AS_V3.tasks[1], projectId: "p2", deletedAt: "2026-12-10T19:00:00", deletedWithProject: true },
      { ...V1_AS_V3.tasks[0], id: "t3", time: null, recurrence: { kind: "daily", interval: 1, until: null } },
      {
        ...V1_AS_V3.tasks[0],
        id: "t4",
        time: "00:00",
        recurrence: { kind: "monthly", interval: 1, until: null, monthDay: 31 },
      },
      {
        ...V1_AS_V3.tasks[0],
        id: "t5",
        time: "23:59",
        priority: "low",
        recurrence: { kind: "yearly", interval: 999, until: null, month: 2, monthDay: 29 },
      },
    ],
    tags: [{ id: "g1", name: "회의" }],
    daysOff: { added: ["2026-12-24"], removed: ["2026-12-25"] },
  });

  function reasonOf(value: unknown): string | null {
    const file = join(picked, "백업.json");
    writeFileSync(file, JSON.stringify(value));
    try {
      createPersistence({ dir, now: at("2026-12-11T10:00:00") }).readImport(file);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  const withTask = (patch: object) => {
    const data = full();
    return { ...data, tasks: data.tasks.map((t, i) => (i === 0 ? { ...t, ...patch } : t)) };
  };
  const withProject = (patch: object) => {
    const data = full();
    return { ...data, projects: [{ ...data.projects[0], ...patch }, data.projects[1]] };
  };
  const without = <T extends object>(item: T, key: keyof T) =>
    Object.fromEntries(Object.entries(item).filter(([k]) => k !== key));

  it("표본 데이터와 모든 칸을 담은 데이터, 내보낸 파일은 그대로 가져온다", () => {
    const seeds = fileURLToPath(new URL("../../../scripts/capture/", import.meta.url));
    const names = readdirSync(seeds).filter((n) => /^seed.*\.json$/.test(n));
    expect(names).toContain("seed.json");
    for (const name of names) {
      const file = join(seeds, name);
      expect(createPersistence({ dir, now: at("2026-12-11T10:00:00") }).readImport(file), name).toEqual(
        JSON.parse(readFileSync(file, "utf8")),
      );
    }
    expect(reasonOf(full())).toBeNull();

    const store = createPersistence({ dir, now: at("2026-12-11T10:00:00") });
    const exported = join(picked, "내보낸 파일.json");
    store.exportTo(exported, full());
    expect(store.readImport(exported)).toEqual(full());
  });

  it("앱을 켤 때의 data.json은 겉모양만 본다. 가져오기가 거부할 항목이 있어도 그대로 읽고 깨진 파일로 치우지 않는다", () => {
    const data = withTask({ priority: "urgent" });
    expect(reasonOf(data)).toContain("Tasker 백업 파일이 아닙니다");
    writeFileSync(join(dir, "data.json"), JSON.stringify(data));

    expect(createPersistence({ dir, now: at("2026-12-11T10:00:00") }).load()).toEqual(data);
    expect(readdirSync(dir)).toEqual(["data.json"]);
  });

  it("겉모양만 맞고 항목의 필수 칸이 빠졌거나 타입이 틀리면 거부한다", () => {
    const bad: [string, unknown][] = [
      ["휴지통 시각 없는 할 일", { ...full(), tasks: [without(full().tasks[0], "deletedAt")] }],
      ["제목이 숫자인 할 일", withTask({ title: 3 })],
      ["메모 없는 할 일", { ...full(), tasks: [without(full().tasks[0], "memo")] }],
      ["태그 목록이 아닌 할 일", withTask({ tagIds: "g1" })],
      ["업무와 함께 지움 표시가 참·거짓이 아님", withTask({ deletedWithProject: "no" })],
      ["할 일 자리에 null", { ...full(), tasks: [null] }],
      ["id가 빈 할 일", withTask({ id: "" })],
      ["이름 없는 리스트", { ...full(), areas: [{ id: "a1", createdAt: "2026-12-01T09:00:00" }] }],
      ["이름이 null인 태그", { ...full(), tags: [{ id: "g1", name: null }] }],
      ["마감 칸이 없는 업무", withProject({ due: undefined })],
      ["메모가 null인 업무", withProject({ memo: null })],
    ];
    for (const [label, value] of bad) expect(reasonOf(value), label).toContain("Tasker 백업 파일이 아닙니다");
  });

  it("날짜는 달력에 있는 yyyy-MM-dd, 시각은 HH:mm, 기록 시각은 yyyy-MM-ddTHH:mm:ss만 받는다", () => {
    const bad: [string, unknown][] = [
      ["할 일 시작일 2/30", withTask({ start: "2026-02-30" })],
      ["할 일 마감 빗금", withTask({ due: "2026/12/09" })],
      ["마감 숫자", withProject({ due: 20261218 })],
      ["시작일 형식", withProject({ start: "12/01" })],
      ["시각 한 자리", withTask({ time: "9:30" })],
      ["시각 24시", withTask({ time: "24:00" })],
      ["시각 초까지", withTask({ time: "14:00:00" })],
      ["완료 시각이 날짜", withTask({ completedAt: "2026-12-08" })],
      ["만든 시각 UTC 표기", withTask({ createdAt: "2026-12-01T00:00:00.000Z" })],
      ["쉬는 날이 날짜가 아님", { ...full(), daysOff: { added: ["12/24"], removed: [] } }],
    ];
    for (const [label, value] of bad) expect(reasonOf(value), label).toContain("Tasker 백업 파일이 아닙니다");
  });

  it("우선순위와 반복 규칙은 앱이 쓰는 값만 받고, 반복 할 일에는 시작일이 있어야 한다", () => {
    const recur = (recurrence: object) => withTask({ recurrence });
    const bad: [string, unknown][] = [
      ["우선순위", withTask({ priority: "urgent" })],
      ["반복 종류", recur({ kind: "hourly", interval: 1, until: null })],
      ["반복 간격 0", recur({ kind: "daily", interval: 0, until: null })],
      ["반복 간격 소수", recur({ kind: "daily", interval: 1.5, until: null })],
      ["반복 끝나는 날 형식", recur({ kind: "daily", interval: 1, until: "2027-13-01" })],
      ["끝나는 날 칸 없음", recur({ kind: "daily", interval: 1 })],
      ["매주 요일 없음", recur({ kind: "weekly", interval: 1, until: null, weekdays: [] })],
      ["매주 요일 8", recur({ kind: "weekly", interval: 1, until: null, weekdays: [8] })],
      ["매월 날짜 32", recur({ kind: "monthly", interval: 1, until: null, monthDay: 32 })],
      ["매년 월 없음", recur({ kind: "yearly", interval: 1, until: null, monthDay: 1 })],
      ["시작일 없는 반복 할 일", withTask({ start: null, time: null })],
    ];
    for (const [label, value] of bad) expect(reasonOf(value), label).toContain("Tasker 백업 파일이 아닙니다");
  });

  it("id가 겹치거나 없는 리스트·업무·태그를 가리키면 거부한다", () => {
    const data = full();
    const bad: [string, unknown][] = [
      ["할 일 id 겹침", { ...data, tasks: [...data.tasks, { ...data.tasks[2] }] }],
      ["업무 id 겹침", { ...data, projects: [data.projects[0], { ...data.projects[1], id: "p1" }] }],
      ["리스트 id 겹침", { ...data, areas: [...data.areas, { ...data.areas[0], name: "다른 이름" }] }],
      ["태그 id 겹침", { ...data, tags: [...data.tags, { id: "g1", name: "다른 태그" }] }],
      ["없는 리스트", withProject({ areaId: "a9" })],
      ["없는 업무", withTask({ projectId: "p9" })],
      ["없는 태그", withTask({ tagIds: ["g1", "g9"] })],
    ];
    for (const [label, value] of bad) expect(reasonOf(value), label).toContain("Tasker 백업 파일이 아닙니다");
  });

  it("거부 이유는 무엇이 틀렸는지 경로와 내용 없이 알린다", () => {
    expect(reasonOf({ ...full(), tasks: [without(full().tasks[0], "deletedAt")] })).toBe(
      "Tasker 백업 파일이 아닙니다(할 일의 휴지통에 넣은 시각 형식이 맞지 않습니다)",
    );
    expect(reasonOf(withTask({ title: "/Users/someone/비밀 경로", time: "x" }))).not.toContain("/Users/");
  });

  it("버전 1·2 파일은 옮긴 결과를 같은 규칙으로 본다", () => {
    expect(reasonOf(V1)).toBeNull();
    expect(reasonOf(V2)).toBeNull();
    expect(reasonOf({ ...V2, tasks: [{ ...V2.tasks[0], scheduled: "12/9" }] })).toBe(
      "Tasker 백업 파일이 아닙니다(할 일의 시작일 형식이 맞지 않습니다)",
    );
    expect(reasonOf({ ...V2, tasks: [null] })).toContain("Tasker 백업 파일이 아닙니다");
    expect(reasonOf({ ...V1, tasks: [{ ...V1.tasks[0], projectId: "p9" }] })).toBe(
      "Tasker 백업 파일이 아닙니다(할 일이 가리키는 업무가 없습니다)",
    );
    expect(reasonOf({ ...V1, tasks: [without(V1.tasks[0], "title")] })).toContain("Tasker 백업 파일이 아닙니다");
    expect(reasonOf({ ...V1, projects: [{ ...V1.projects[0], due: "2026-12-32" }] })).toContain(
      "Tasker 백업 파일이 아닙니다",
    );
  });

  it("거부하면 데이터 보관 폴더와 고른 파일을 건드리지 않는다. 가져오기(바꾸기)도 같은 확인으로 거부한다", () => {
    const store = createPersistence({ dir, now: at("2026-12-11T14:30:05") });
    store.save(sample("지금 데이터"));
    const before = readFileSync(join(dir, "data.json"), "utf8");
    const value = withTask({ deletedAt: undefined });
    const text = JSON.stringify(value);
    const file = join(picked, "백업.json");
    writeFileSync(file, text);

    expect(() => store.readImport(file)).toThrow("Tasker 백업 파일이 아닙니다");
    expect(() => store.importData(sample("화면의 데이터"), value)).toThrow("Tasker 백업 파일이 아닙니다");

    expect(readFileSync(file, "utf8")).toBe(text);
    expect(readdirSync(picked)).toEqual(["백업.json"]);
    expect(readdirSync(dir)).toEqual(["data.json"]);
    expect(readFileSync(join(dir, "data.json"), "utf8")).toBe(before);
  });
});
