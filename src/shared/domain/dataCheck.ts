import { isRecord } from "../isRecord";
import { dateOf, isISODate, isTime } from "./dates";
import { isRecurrence } from "./recurrence";
import { type Area, type Data, PRIORITIES, type Project, type Tag, type Task } from "./types";

type Check = (v: unknown) => boolean;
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
const localDateTime: Check = (v) =>
  typeof v === "string" && /^.{10}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v) && isISODate(dateOf(v));

const field = (label: string, check: Check): Field => ({ label, check });

const AREA = {
  id: field("id", id),
  name: field("이름", text),
  start: field("시작일", nullable(isISODate)),
  due: field("마감", nullable(isISODate)),
  memo: field("메모", text),
  completedAt: field("완료 시각", nullable(localDateTime)),
  createdAt: field("만든 시각", localDateTime),
  deletedAt: field("휴지통에 넣은 시각", nullable(localDateTime)),
} satisfies Record<keyof Area, Field>;

const PROJECT = {
  id: field("id", id),
  name: field("이름", text),
  areaId: field("리스트", nullable(id)),
  start: field("시작일", nullable(isISODate)),
  due: field("마감", nullable(isISODate)),
  memo: field("메모", text),
  completedAt: field("완료 시각", nullable(localDateTime)),
  createdAt: field("만든 시각", localDateTime),
  deletedAt: field("휴지통에 넣은 시각", nullable(localDateTime)),
  deletedWithArea: field("리스트와 함께 지운 표시", bool),
} satisfies Record<keyof Project, Field>;

const TASK = {
  id: field("id", id),
  title: field("제목", text),
  projectId: field("업무", nullable(id)),
  start: field("시작일", nullable(isISODate)),
  due: field("마감", nullable(isISODate)),
  time: field("시각", nullable(isTime)),
  memo: field("메모", text),
  completedAt: field("완료 시각", nullable(localDateTime)),
  createdAt: field("만든 시각", localDateTime),
  priority: field("우선순위", (v) => PRIORITIES.some((p) => p === v)),
  tagIds: field("태그", listOf(id)),
  recurrence: field("반복 규칙", nullable(isRecurrence)),
  deletedAt: field("휴지통에 넣은 시각", nullable(localDateTime)),
  deletedWithProject: field("업무와 함께 지운 표시", bool),
} satisfies Record<keyof Task, Field>;

const TAG = {
  id: field("id", id),
  name: field("이름", text),
} satisfies Record<keyof Tag, Field>;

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

type DataShape = {
  version: 3;
  areas: unknown[];
  projects: unknown[];
  tasks: unknown[];
  tags: unknown[];
  daysOff: { added: unknown[]; removed: unknown[] };
};

function shapeProblem(shape: DataShape): string | null {
  const problem =
    itemsProblem(shape.areas, "리스트", AREA) ??
    itemsProblem(shape.projects, "업무", PROJECT) ??
    itemsProblem(shape.tasks, "할 일", TASK) ??
    itemsProblem(shape.tags, "태그", TAG);
  if (problem) return problem;
  if (!listOf(isISODate)(shape.daysOff.added) || !listOf(isISODate)(shape.daysOff.removed))
    return "쉬는 날의 날짜 형식이 맞지 않습니다";
  return null;
}

const isDataShaped = (shape: DataShape): shape is Data => shapeProblem(shape) === null;

export function dataProblem(shape: DataShape): string | null {
  return isDataShaped(shape) ? referenceProblem(shape) : shapeProblem(shape);
}

function referenceProblem(data: Data): string | null {
  const areaIds = new Set(data.areas.map((a) => a.id));
  const projectIds = new Set(data.projects.map((p) => p.id));
  const tagIds = new Set(data.tags.map((t) => t.id));
  if (data.projects.some((p) => p.areaId !== null && !areaIds.has(p.areaId)))
    return "업무가 가리키는 리스트가 없습니다";
  if (data.tasks.some((t) => t.projectId !== null && !projectIds.has(t.projectId)))
    return "할 일이 가리키는 업무가 없습니다";
  if (data.tasks.some((t) => t.tagIds.some((tagId) => !tagIds.has(tagId)))) return "할 일이 가리키는 태그가 없습니다";
  if (data.tasks.some((t) => t.recurrence !== null && t.start === null)) return "반복 할 일에 시작일이 없습니다";
  return null;
}
