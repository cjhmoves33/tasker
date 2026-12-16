import type { AiChanged, AiProblem, AiRejection, DomainErrorCode } from "../../../shared/domain";
import type { AiLaunch } from "../../../shared/ipc";
import { errorMessage } from "./format";

const DID_TEXT: Record<AiChanged["did"], string> = {
  added: "추가함",
  edited: "고침",
  completed: "완료함",
  deleted: "삭제함",
};
const DID_ORDER: AiChanged["did"][] = ["added", "edited", "completed", "deleted"];

function countText(changes: AiChanged[]): string {
  const projects = changes.filter((c) => c.kind === "project").length;
  const tasks = changes.length - projects;
  return [projects > 0 && `업무 ${projects}개`, tasks > 0 && `할 일 ${tasks}개`].filter(Boolean).join(", ");
}

export function changeNotice(changes: AiChanged[]): string | null {
  if (changes.length === 0) return null;
  if (changes.length === 1) return `AI가 ${DID_TEXT[changes[0].did]}: ${changes[0].name}`;
  const parts = DID_ORDER.flatMap((did) => {
    const same = changes.filter((c) => c.did === did);
    return same.length > 0 ? [`${countText(same)} ${DID_TEXT[did]}`] : [];
  });
  return `AI가 ${parts.join(", ")}`;
}

export function keptNotice(kept: AiChanged[]): string | null {
  if (kept.length === 0) return null;
  const what = kept.length === 1 ? kept[0].name : countText(kept);
  return `직접 고친 것은 그대로 두었습니다: ${what}`;
}

const AI_PROBLEM_TEXT: Record<Exclude<AiProblem, DomainErrorCode>, string> = {
  "changed-since-read": "읽은 뒤 Tasker에서 바뀌었습니다. 다시 읽고 고치세요.",
  "given-twice": "한 번에 같은 항목을 두 번 고칠 수 없습니다. 하나로 합쳐 다시 보내세요.",
  "memo-partly-read": "메모의 앞부분만 읽었습니다. get_items로 전체를 읽은 뒤 바꾸거나 append로 덧붙이세요.",
  "time-needs-one-day": "시각은 하루짜리 할 일에만 있습니다. start와 due를 같은 날로 함께 보내세요.",
  "unknown-area": "가리킨 리스트를 찾을 수 없습니다. overview에서 리스트의 id를 다시 확인하세요.",
  "unknown-project":
    "가리킨 업무를 찾을 수 없습니다. 삭제됐거나 id가 틀렸습니다. overview나 find_items에서 업무의 id를 다시 확인하세요.",
  "unknown-tag": "없는 태그입니다. overview에 있는 태그만 붙일 수 있습니다. 새 태그는 사용자가 Tasker에서 만듭니다.",
};

const isOnlyForAi = (problem: AiProblem): problem is keyof typeof AI_PROBLEM_TEXT =>
  Object.hasOwn(AI_PROBLEM_TEXT, problem);

const problemText = (problem: AiProblem): string =>
  isOnlyForAi(problem) ? AI_PROBLEM_TEXT[problem] : errorMessage(problem);

export const aiRejectionText = ({ problem, what }: AiRejection): string => `"${what}": ${problemText(problem)}`;

const shellWord = (word: string) => (/^[\w./:=@-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`);

export function claudeCodeCommand({ command, args, env }: AiLaunch): string {
  const envArgs = Object.entries(env).flatMap(([name, value]) => ["--env", `${name}=${value}`]);
  const options = [...envArgs, "--transport", "stdio", "--scope", "user"];
  return ["claude", "mcp", "add", ...options, "tasker", "--", command, ...args].map(shellWord).join(" ");
}

export const claudeAppConfig = (launch: AiLaunch): string =>
  JSON.stringify({ mcpServers: { tasker: launch } }, null, 2);
