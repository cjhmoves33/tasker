import { isRecord } from "../isRecord";
import { dateOf, isISODate, isTime } from "./dates";
import { isRecurrence } from "./recurrence";
import { type Area, type Data, PRIORITIES, type Project, type Tag, type Task } from "./types";

// 데이터 전체가 지금 도메인 타입에 맞는지 항목 단위로 깊게 본다(docs/design/modules.md 1장 dataProblem).
// 저장 모듈의 가져오기만 부른다. 앱을 켤 때의 load()는 쓰지 않는다. 정상 데이터를 깨진 것으로 잘못 치울 위험이 있어서다.
// 날짜·시각·반복 규칙은 명령과 같은 술어(dates.ts isISODate·isTime, recurrence.ts isRecurrence)로 본다.

type Check = (v: unknown) => boolean;
/** 칸 하나: 이유에 쓸 이름과 확인 */
type Field = { label: string; check: Check };

const text: Check = (v) => typeof v === "string";
const id: Check = (v) => typeof v === "string" && v !== "";
const bool: Check = (v) => typeof v === "boolean";
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const listOf =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
/** 'yyyy-MM-ddTHH:mm:ss' 로컬 시각. 앱은 늘 이 형식으로 쓴다(toLocalDateTime) */
const dateTime: Check = (v) =>
  typeof v === "string" && /^.{10}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v) && isISODate(dateOf(v));

const field = (label: string, check: Check): Field => ({ label, check });

// 도메인 타입에 칸이 늘면 satisfies가 타입 검사에서 잡는다. 여기에 그 칸의 확인을 더해야 한다
const AREA = {
  id: field("id", id),
  name: field("이름", text),
  createdAt: field("만든 시각", dateTime),
} satisfies Record<keyof Area, Field>;

const PROJECT = {
  id: field("id", id),
  name: field("이름", text),
  areaId: field("리스트", nullable(id)),
  start: field("시작일", nullable(isISODate)),
  due: field("마감", isISODate),
  memo: field("메모", text),
  completedAt: field("완료 시각", nullable(dateTime)),
  createdAt: field("만든 시각", dateTime),
  deletedAt: field("휴지통에 넣은 시각", nullable(dateTime)),
} satisfies Record<keyof Project, Field>;

const TASK = {
  id: field("id", id),
  title: field("제목", text),
  projectId: field("업무", nullable(id)),
  scheduled: field("예정일", nullable(isISODate)),
  time: field("시각", nullable(isTime)),
  memo: field("메모", text),
  completedAt: field("완료 시각", nullable(dateTime)),
  createdAt: field("만든 시각", dateTime),
  priority: field("우선순위", (v) => PRIORITIES.includes(v as Task["priority"])),
  tagIds: field("태그", listOf(id)),
  recurrence: field("반복 규칙", nullable(isRecurrence)),
  deletedAt: field("휴지통에 넣은 시각", nullable(dateTime)),
  deletedWithProject: field("업무와 함께 지운 표시", bool),
} satisfies Record<keyof Task, Field>;

const TAG = {
  id: field("id", id),
  name: field("이름", text),
} satisfies Record<keyof Tag, Field>;

/** 항목 목록 하나를 칸마다 확인하고 id가 겹치지 않는지 본다. 틀렸으면 이유, 맞으면 null */
function itemsProblem(items: unknown[], kind: string, fields: Record<string, Field>): string | null {
  const ids = new Set<unknown>();
  for (const item of items) {
    if (!isRecord(item)) return `${kind} 형식이 맞지 않습니다`;
    for (const [key, { label, check }] of Object.entries(fields)) {
      if (!check(item[key])) return `${kind}의 ${label} 형식이 맞지 않습니다`;
    }
    if (ids.has(item.id)) return `${kind}의 id가 겹칩니다`;
    ids.add(item.id);
  }
  return null;
}

/**
 * 데이터가 지금 도메인 타입과 규칙에 맞는지 본다. 맞으면 null, 틀렸으면 이유.
 * 맨 위 모양(버전 2, 배열들)은 부르는 쪽이 이미 본 것으로 여긴다(저장 모듈 isData).
 * 이유에는 무엇이 틀렸는지만 쓰고 항목 내용(제목 등)은 넣지 않는다.
 * - 리스트·업무·할 일·태그: 필수 칸과 타입(문자열·null 허용, 날짜·시각 형식, 우선순위 값, 반복 규칙 모양), 종류마다 id 중복
 * - 업무의 리스트, 할 일의 업무·태그가 있는 것을 가리키는지
 * - 반복 할 일에는 예정일이 있는지(반복의 다음 예정일을 예정일에서 센다)
 * - 쉬는 날: 더한 날·뺀 날이 날짜 목록인지
 */
export function dataProblem(data: Data): string | null {
  const problem =
    itemsProblem(data.areas, "리스트", AREA) ??
    itemsProblem(data.projects, "업무", PROJECT) ??
    itemsProblem(data.tasks, "할 일", TASK) ??
    itemsProblem(data.tags, "태그", TAG);
  if (problem) return problem;
  if (!listOf(isISODate)(data.daysOff.added) || !listOf(isISODate)(data.daysOff.removed))
    return "쉬는 날의 날짜 형식이 맞지 않습니다";

  const areaIds = new Set(data.areas.map((a) => a.id));
  const projectIds = new Set(data.projects.map((p) => p.id));
  const tagIds = new Set(data.tags.map((t) => t.id));
  if (data.projects.some((p) => p.areaId !== null && !areaIds.has(p.areaId)))
    return "업무가 가리키는 리스트가 없습니다";
  if (data.tasks.some((t) => t.projectId !== null && !projectIds.has(t.projectId)))
    return "할 일이 가리키는 업무가 없습니다";
  if (data.tasks.some((t) => t.tagIds.some((tagId) => !tagIds.has(tagId)))) return "할 일이 가리키는 태그가 없습니다";
  if (data.tasks.some((t) => t.recurrence !== null && t.scheduled === null)) return "반복 할 일에 예정일이 없습니다";
  return null;
}
