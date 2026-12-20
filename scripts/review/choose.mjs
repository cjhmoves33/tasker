import { z } from "zod";
import { EFFORT } from "./claude.mjs";
import { hunksOf, readAt } from "./materials.mjs";
import { choicePrompt, KINDS } from "./prompts.mjs";
import { bareText, childrenOf, parse } from "./syntax.mjs";
import { TEST_FILE } from "./changedChecks.mjs";

const CODE_FILE = /\.(?:[cm]?[jt]sx?|css|jsonc?)$/;
const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*(?:\s|\/|$))/;
const SUPPRESSION = /(?:oxlint|eslint)-disable|@(?:ts-(?:ignore|expect-error|nocheck)|public)\b|prettier-ignore/;
const OUTSIDE_INPUT = /^src\/(?:main|preload)\/|^src\/shared\/ipc\.ts$/;
const DEPENDENCY_FILES = /^(?:pnpm-lock\.yaml|pnpm-workspace\.yaml|patches\/.+)$/;
const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "pnpm"];
const SAVED_FORMAT = /^src\/main\/persistence\//;

const pathsOf = (files) => files.flatMap(({ path, oldPath }) => [path, oldPath]);

function changesDependencies(root, from, to, files) {
  if (pathsOf(files).some((path) => DEPENDENCY_FILES.test(path))) return true;
  if (!files.some(({ path }) => path === "package.json")) return false;
  const fieldsAt = (tree) => {
    const manifest = JSON.parse(readAt(root, tree, "package.json") ?? "{}");
    return JSON.stringify(DEPENDENCY_FIELDS.map((field) => manifest[field] ?? null));
  };
  return fieldsAt(from) !== fieldsAt(to);
}

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

function functionBodies(node) {
  if (FUNCTIONS.has(node.type) && node.body) return [node.body];
  return childrenOf(node).flatMap(functionBodies);
}

/** 내보낸 것마다 쓰는 쪽이 보는 부분. 함수의 몸통은 빠진다 */
function exportsOf(path, text) {
  const source = parse(path, text);
  if (source === null) return null;
  return source.program.body
    .filter((node) => node.type.startsWith("Export"))
    .map((node) => bareText(source, node, functionBodies(node)));
}

export function changesExport(path, before, after) {
  const old = exportsOf(path, before);
  const now = after === null ? [] : exportsOf(path, after);
  if (old === null || now === null) return before !== after;
  return old.some((exported) => !now.includes(exported));
}

function changesExistingExport(root, from, to, files) {
  return files.some(({ path, oldPath, generated }) => {
    if (generated || !SCRIPT_FILE.test(oldPath) || TEST_FILE.test(oldPath)) return false;
    const before = readAt(root, from, oldPath);
    return before !== null && (path !== oldPath || changesExport(path, before, readAt(root, to, path)));
  });
}

function addsComment(root, from, to, files) {
  return files
    .filter(({ path, generated, binary }) => !generated && !binary && CODE_FILE.test(path))
    .flatMap((file) => hunksOf(root, from, to, file).flatMap(({ added }) => added))
    .some((line) => COMMENT_LINE.test(line) || SUPPRESSION.test(line));
}

/**
 * 규칙이 정한, 반드시 할 리뷰. Claude의 답으로 빠지지 않는다.
 * @returns {{ kind: string, why: string }[]}
 */
export function requiredReviews(root, from, to, files, { split = false } = {}) {
  const paths = pathsOf(files);
  const security = [
    paths.some((path) => OUTSIDE_INPUT.test(path)) && "메인, preload, IPC를 바꿨다",
    changesDependencies(root, from, to, files) && "의존성을 바꿨다",
  ];
  const impact = [
    paths.some((path) => SAVED_FORMAT.test(path)) && "저장 형식을 다루는 코드를 바꿨다",
    changesExistingExport(root, from, to, files) && "기존 export를 바꾸거나 지웠다",
    split && "변경이 커서 기본 리뷰를 나눴다",
  ];
  const comments = [addsComment(root, from, to, files) && "주석이나 lint 억제를 더했다"];
  return Object.entries({ basic: ["늘 한다"], security, impact, comments })
    .map(([kind, reasons]) => ({ kind, why: reasons.filter(Boolean).join(", ") }))
    .filter(({ why }) => why !== "");
}

// 목록 밖의 종류를 적은 답도 받아서 그 줄만 버린다. 모양으로 막으면 답 전체가 실패한다
const CHOICE = z.object({ add: z.array(z.object({ kind: z.string(), why: z.string() })) });

/**
 * 규칙이 정한 것에 더할 리뷰를 Claude에게 고르게 한다. 고르지 못하면 규칙이 정한 것만으로 간다.
 * @returns {Promise<{ added: { kind: string, why: string }[], failed: string | null, models: string[], costUsd: number }>}
 */
export async function chooseMore({ ask, cwd, required, materials }) {
  const menu = Object.keys(KINDS).filter((kind) => kind !== "basic" && !required.some((r) => r.kind === kind));
  if (menu.length === 0) return { added: [], failed: null, models: [], costUsd: 0 };
  try {
    const prompt = choicePrompt({ menu, required, ...materials });
    const { answer, models, costUsd } = await ask({ prompt, schema: CHOICE, effort: EFFORT.choose, cwd });
    const added = menu.flatMap((kind) => {
      const why = answer.add.find((choice) => choice.kind === kind)?.why.trim();
      return why ? [{ kind, why }] : [];
    });
    return { added, failed: null, models, costUsd };
  } catch (error) {
    return { added: [], failed: error.message, models: [], costUsd: 0 };
  }
}
