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
  dataProblem,
  emptyData,
  toCompactLocalDateTime,
  toISODate,
} from "../../shared/domain";
import { isRecord } from "../../shared/isRecord";

type Persistence = {
  load(): Data;
  save(data: unknown): void;
  /** 내보내기: data를 맥 저장 창에서 고른 경로에 저장 파일과 같은 형식으로 원자적으로 쓴다 */
  exportTo(path: string, data: unknown): void;
  /**
   * 가져올 파일(맥 열기 창에서 고른 것)을 불러오기와 같은 규칙으로 읽는다: 버전 2는 그대로, 버전 1은 옮긴다.
   * 그다음 항목 단위로 형식을 깊게 확인한다(도메인 dataProblem, 버전 1은 옮긴 결과를 본다).
   * 고른 파일은 건드리지 않는다(깨진 파일 치우기, data.v1.json 사본 없음). 못 읽으면 이유를 담은 오류를 던진다
   */
  readImport(path: string): Data;
  /**
   * 가져오기: 지금 데이터(화면의 것)를 데이터 폴더에 data.before-import-<날짜-시각>.json 사본으로 남기고,
   * 가져온 데이터로 바꿔 저장한다. 사본을 못 만들면 바꾸지 않는다. 사본 경로를 돌려준다(main의 로그용)
   * 가져온 데이터는 readImport와 같은 깊은 확인을 한 번 더 한다(화면이 되돌려 보낸 것이라서)
   */
  importData(current: unknown, incoming: unknown): string;
};

const KEEP_BACKUPS = 7;
const BACKUP_NAME = /^data-\d{4}-\d{2}-\d{2}\.json$/;
/** 버전 1 파일을 처음 옮길 때 남기는 사본 */
const V1_COPY = "data.v1.json";

function isData(value: unknown): value is Data {
  return (
    isRecord(value) &&
    value.version === 2 &&
    Array.isArray(value.areas) &&
    Array.isArray(value.projects) &&
    Array.isArray(value.tasks) &&
    Array.isArray(value.tags) &&
    isRecord(value.daysOff) &&
    Array.isArray(value.daysOff.added) &&
    Array.isArray(value.daysOff.removed)
  );
}

/**
 * v1 앱이 쓰던 형식. 굳은 형식이라 지금의 타입에서 끌어오지 않고 그대로 적어 둔다.
 * 그래야 할 일·업무에 필드가 늘었을 때 fromV1이 기본값을 빠뜨리면 타입 검사가 잡는다.
 */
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

/** v1 데이터를 v2로 옮긴다. 원래 값은 그대로 두고 v2에서 더한 자리를 기본값으로 채운다 */
function fromV1(v1: V1Data): Data {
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
  text: "데이터 폴더에 쓸 수 없습니다. 폴더 권한을 확인하세요",
};
const NO_SPACE: FileFix = { codes: ["ENOSPC"], text: "디스크 공간이 모자랍니다. 공간을 비운 뒤 다시 하세요" };

/** Node 오류 문구에는 파일 경로가 들어 있어서, 내보내기·가져오기의 경로를 화면에 넘기지 않으려고 코드만 쓴다. */
function fileFailure(e: unknown, failed: string, denied: FileFix): Error {
  const code = e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : "알 수 없는 오류";
  const fix = [denied, NO_SPACE].find((f) => f.codes.includes(code));
  return new Error(`${fix?.text ?? failed}(${code})`);
}

/** 읽은 값을 v2 Data로 돌려준다. 버전 2는 그대로, 버전 1은 옮긴다. 형식이 틀렸으면 null. 불러오기와 가져오기가 같은 규칙을 쓴다 */
function dataFrom(value: unknown): Data | null {
  if (isData(value)) return value;
  return isV1Data(value) ? fromV1(value) : null;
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

/**
 * 앱 데이터를 JSON 파일 하나로 읽고 쓴다.
 * - 저장은 임시 파일에 쓴 뒤 이름을 바꾼다(원자적 쓰기).
 * - 그날 처음 덮어쓸 때 직전 파일을 backups/data-YYYY-MM-DD.json으로 복사하고, 최근 7일치만 남긴다.
 * - 파일이 깨졌으면 data.corrupt-<시각>.json으로 치워 두고 가장 최근의 온전한 백업을 읽는다.
 *   읽은 백업은 바로 data.json으로 써 둔다. 저장 없이 꺼도 다음에 같은 데이터로 연다.
 * - 버전 1 파일(백업 포함)은 버전 2로 옮겨 돌려준다. 옮기기 전 파일은 data.v1.json으로 복사해 둔다.
 *   사본이 이미 있으면 처음 사본을 그대로 둔다. 온전한 버전 1 data.json은 다음 저장 때 버전 2로 바뀐다.
 */
export function createPersistence({ dir, now }: { dir: string; now: () => Date }): Persistence {
  const file = join(dir, "data.json");
  const backups = join(dir, "backups");
  const stamp = () => toCompactLocalDateTime(now());

  /** 파일을 읽어 v2 Data로 돌려준다. 버전 1이면 data.v1.json 사본을 남기고 옮긴다. 형식이 틀렸으면 null */
  function readAndMigrate(path: string): Data | null {
    const value = parseJSON(readFileSync(path, "utf8"));
    if (isV1Data(value)) {
      // 사본을 못 남기면 여기서 예외로 멈춘다. 안전망 없이 옮기지 않는다
      const copy = join(dir, V1_COPY);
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
      const copy = join(dir, `data.before-import-${stamp()}.json`);
      try {
        writeFileSync(copy, toJson(current), { flag: "wx" });
      } catch (e) {
        throw fileFailure(e, "지금 데이터의 사본을 만들지 못했습니다", DATA_FOLDER_DENIED);
      }
      try {
        save(incoming);
      } catch (e) {
        throw fileFailure(e, "가져온 데이터를 저장하지 못했습니다", DATA_FOLDER_DENIED);
      }
      return copy;
    },
  };
}
