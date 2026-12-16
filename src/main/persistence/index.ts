import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  type Data,
  type ISODate,
  type LocalDateTime,
  type Period,
  type Task,
  dataProblem,
  emptyData,
  toCompactLocalDateTime,
  toISODate,
} from "../../shared/domain";
import { isRecord } from "../../shared/isRecord";

type Persistence = {
  dataFile: string;
  load(): Data;
  save(data: unknown): void;
  exportTo(path: string, data: unknown): void;
  readImport(path: string): Data;
  importData(current: unknown, incoming: unknown): { beforeImportCopy: string };
};

const KEEP_BACKUPS = 7;
const BACKUP_NAME = /^data-\d{4}-\d{2}-\d{2}\.json$/;
const copyNameOf = (version: OldData["version"]) => `data.v${version}.json`;

function hasDataShape(value: unknown, version: number): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    value.version === version &&
    Array.isArray(value.areas) &&
    Array.isArray(value.projects) &&
    Array.isArray(value.tasks) &&
    Array.isArray(value.tags) &&
    isRecord(value.daysOff) &&
    Array.isArray(value.daysOff.added) &&
    Array.isArray(value.daysOff.removed)
  );
}

const isData = (value: unknown): value is Data => hasDataShape(value, 3);

type V1Data = {
  version: 1;
  areas: { id: string; name: string; createdAt: LocalDateTime }[];
  projects: {
    id: string;
    name: string;
    areaId: string | null;
    start: ISODate | null;
    due: ISODate;
    memo: string;
    completedAt: LocalDateTime | null;
    createdAt: LocalDateTime;
  }[];
  tasks: {
    id: string;
    title: string;
    projectId: string | null;
    scheduled: ISODate | null;
    time: string | null;
    memo: string;
    completedAt: LocalDateTime | null;
    createdAt: LocalDateTime;
  }[];
};

function isV1Data(value: unknown): value is V1Data {
  return (
    isRecord(value) &&
    value.version === 1 &&
    Array.isArray(value.areas) &&
    Array.isArray(value.projects) &&
    Array.isArray(value.tasks)
  );
}

type V2Data = {
  version: 2;
  areas: V1Data["areas"];
  projects: (V1Data["projects"][number] & { deletedAt: LocalDateTime | null })[];
  tasks: (Omit<Task, keyof Period> & { scheduled: ISODate | null })[];
  tags: Data["tags"];
  daysOff: Data["daysOff"];
};
const isV2Data = (value: unknown): value is V2Data => hasDataShape(value, 2);

type OldData = V1Data | V2Data;
const isOldData = (value: unknown): value is OldData => isV1Data(value) || isV2Data(value);

const fromOld = (old: OldData): Data => fromV2(old.version === 1 ? fromV1(old) : old);

function fromV2(v2: V2Data): Data {
  return {
    ...v2,
    version: 3,
    areas: v2.areas.map((a) => ({ ...a, start: null, due: null, memo: "", completedAt: null, deletedAt: null })),
    projects: v2.projects.map((p) => ({ ...p, deletedWithArea: false })),
    tasks: v2.tasks.map((task) => {
      const { scheduled, ...rest } = { ...task };
      return { ...rest, start: scheduled, due: scheduled };
    }),
  };
}

function fromV1(v1: V1Data): V2Data {
  return {
    version: 2,
    areas: v1.areas,
    projects: v1.projects.map((p) => ({ ...p, deletedAt: null })),
    tasks: v1.tasks.map((t) => ({
      ...t,
      priority: "none",
      tagIds: [],
      recurrence: null,
      deletedAt: null,
      deletedWithProject: false,
    })),
    tags: [],
    daysOff: { added: [], removed: [] },
  };
}

const toJson = (data: Data): string => JSON.stringify(data, null, 2);

function writeJsonAtomically(path: string, data: Data): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, toJson(data));
  renameSync(tmp, path);
}

type FileFix = { codes: readonly string[]; text: string };

const PICKED_FOLDER_DENIED: FileFix = {
  codes: ["EACCES", "EPERM", "EROFS"],
  text: "이 폴더에 쓸 수 없습니다. 폴더 권한을 확인하거나 다른 폴더를 고르세요",
};
const PICKED_FILE_DENIED: FileFix = {
  codes: ["EACCES", "EPERM"],
  text: "이 파일을 읽을 권한이 없습니다. 파일 권한을 확인하세요",
};
const DATA_FOLDER_DENIED: FileFix = {
  codes: ["EACCES", "EPERM"],
  text: "데이터 보관 폴더에 쓸 수 없습니다. 폴더 권한을 확인하세요",
};
const NO_SPACE: FileFix = { codes: ["ENOSPC"], text: "디스크 공간이 모자랍니다. 공간을 비운 뒤 다시 하세요" };

function fileFailure(e: unknown, failed: string, denied: FileFix): Error {
  const code = e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : "알 수 없는 오류";
  const fix = [denied, NO_SPACE].find((f) => f.codes.includes(code));
  return new Error(`${fix?.text ?? failed}(${code})`);
}

function dataFrom(value: unknown): Data | null {
  if (isData(value)) return value;
  return isOldData(value) ? fromOld(value) : null;
}

function requireImportable(data: Data): void {
  const problem = dataProblem(data);
  if (problem) throw new Error(`Tasker 백업 파일이 아닙니다(${problem})`);
}

function parseJSON(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function createPersistence({ dir, now }: { dir: string; now: () => Date }): Persistence {
  const file = join(dir, "data.json");
  const backups = join(dir, "backups");
  const stamp = () => toCompactLocalDateTime(now());

  function readAndMigrate(path: string): Data | null {
    const value = parseJSON(readFileSync(path, "utf8"));
    if (isOldData(value)) {
      const copy = join(dir, copyNameOf(value.version));
      if (!existsSync(copy)) copyFileSync(path, copy);
    }
    return dataFrom(value);
  }

  const backupNames = (): string[] =>
    existsSync(backups)
      ? readdirSync(backups)
          .filter((f) => BACKUP_NAME.test(f))
          .sort()
      : [];

  function backupBeforeOverwrite(): void {
    if (!existsSync(file)) return;
    const target = join(backups, `data-${toISODate(now())}.json`);
    if (existsSync(target)) return;
    mkdirSync(backups, { recursive: true });
    copyFileSync(file, target);
    for (const f of backupNames().slice(0, -KEEP_BACKUPS)) rmSync(join(backups, f));
  }

  function latestBackup(): Data | null {
    for (const name of backupNames().reverse()) {
      const data = readAndMigrate(join(backups, name));
      if (data) return data;
    }
    return null;
  }

  function save(data: unknown): void {
    if (!isData(data)) throw new Error("저장할 데이터의 형식이 올바르지 않습니다");
    mkdirSync(dir, { recursive: true });
    backupBeforeOverwrite();
    writeJsonAtomically(file, data);
  }

  return {
    dataFile: file,
    load() {
      if (!existsSync(file)) return emptyData();
      const data = readAndMigrate(file);
      if (data) return data;
      const recovered = latestBackup();
      const corrupt = join(dir, `data.corrupt-${stamp()}.json`);
      if (!recovered) {
        renameSync(file, corrupt);
        return emptyData();
      }
      copyFileSync(file, corrupt);
      writeJsonAtomically(file, recovered);
      return recovered;
    },
    save,
    exportTo(path, data) {
      if (!isData(data)) throw new Error("내보낼 데이터의 형식이 올바르지 않습니다");
      try {
        writeJsonAtomically(path, data);
      } catch (e) {
        throw fileFailure(e, "파일을 쓰지 못했습니다", PICKED_FOLDER_DENIED);
      }
    },
    readImport(path) {
      let text: string;
      try {
        text = readFileSync(path, "utf8");
      } catch (e) {
        throw fileFailure(e, "파일을 읽지 못했습니다", PICKED_FILE_DENIED);
      }
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        throw new Error("파일이 깨졌거나 JSON 파일이 아닙니다");
      }
      const data = dataFrom(value);
      if (!data) throw new Error("Tasker 백업 파일이 아닙니다");
      requireImportable(data);
      return data;
    },
    importData(current, incoming) {
      if (!isData(current) || !isData(incoming)) throw new Error("가져올 데이터의 형식이 올바르지 않습니다");
      requireImportable(incoming);
      mkdirSync(dir, { recursive: true });
      const beforeImportCopy = join(dir, `data.before-import-${stamp()}.json`);
      try {
        writeFileSync(beforeImportCopy, toJson(current), { flag: "wx" });
      } catch (e) {
        throw fileFailure(e, "지금 데이터의 사본을 만들지 못했습니다", DATA_FOLDER_DENIED);
      }
      try {
        save(incoming);
      } catch (e) {
        throw fileFailure(e, "가져온 데이터를 저장하지 못했습니다", DATA_FOLDER_DENIED);
      }
      return { beforeImportCopy };
    },
  };
}
