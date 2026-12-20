import { z } from "zod";
import { EXCEPTION_LIST, TEST_FILE } from "./changedChecks.mjs";
import { EFFORT } from "./claude.mjs";
import { hunksOf, pathsOf, readAt } from "./materials.mjs";
import { choicePrompt, KINDS } from "./prompts.mjs";
import { bareLines, childrenOf, parse, without } from "./syntax.mjs";

const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;
const SLASH_COMMENT_FILE = /\.(?:[cm]?[jt]sx?|css|jsonc?)$/;
const HASH_COMMENT_FILE = /\.(?:ya?ml|sh)$|^\.githooks\//;
const SLASH_COMMENT = /^\{?\/\*|^\/\/|^\*(?:\s|\/|$)/;
const HASH_COMMENT = /^#(?!!)/;
const SUPPRESSION = /(?:oxlint|eslint)-disable|@(?:ts-(?:ignore|expect-error|nocheck)|public)\b|prettier-ignore/;
const OUTSIDE_INPUT = /^src\/(?:main|preload)\/|^src\/shared\/ipc\.ts$/;
const DEPENDENCY_FILES = /^(?:pnpm-lock\.yaml|pnpm-workspace\.yaml|patches\/.+)$/;
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
  "pnpm",
  "packageManager",
];
const WORKFLOW = /^\.github\/workflows\//;
const SAVED_FORMAT = /^src\/main\/persistence\//;

function changesDependencies(root, from, to, files) {
  if (pathsOf(files).some((path) => DEPENDENCY_FILES.test(path))) return true;
  const usesChanged = files
    .filter(({ path }) => WORKFLOW.test(path))
    .flatMap((file) => hunksOf(root, from, to, file).flatMap(({ added }) => added))
    .some((line) => /\buses:/.test(line));
  if (usesChanged) return true;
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

function namesUsedIn(node) {
  const body = FUNCTIONS.has(node.type) ? node.body : undefined;
  const inside = childrenOf(node)
    .filter((child) => child !== body)
    .flatMap(namesUsedIn);
  return node.type === "Identifier" ? [node.name, ...inside] : inside;
}

function declaredNames(node) {
  if (node.type === "VariableDeclaration") return node.declarations.map(({ id }) => id.name).filter(Boolean);
  return node.id?.name ? [node.id.name] : [];
}

/**
 * 내보낸 것마다의 겉모습. 그것이 쓰는, 내보내지 않은 선언까지 따라간다.
 * 함수의 몸통은 뺀다. 몸통만 바뀐 것은 기본 리뷰가 보고, 넣으면 거의 모든 변경이 여기 걸린다.
 */
function exportsOf(path, text) {
  const source = parse(path, text);
  if (source === null) return null;
  const { body } = source.program;
  const declared = new Map(
    body.flatMap((node) => declaredNames(node.declaration ?? node).map((name) => [name, node.declaration ?? node])),
  );
  const outline = (node, seen = new Set()) => {
    const used = namesUsedIn(node).filter((name) => declared.has(name) && declared.get(name) !== node);
    const lines = bareLines(source, node, functionBodies(node));
    for (const name of new Set(used)) {
      if (seen.has(name)) continue;
      seen.add(name);
      lines.push(...outline(declared.get(name), seen));
    }
    return lines;
  };
  return body
    .filter((node) => node.type.startsWith("Export"))
    .flatMap((node) => {
      if (!node.specifiers?.length) return [outline(node).join("\n")];
      const from = node.source?.raw ?? "";
      return node.specifiers.map((specifier) => [...outline(specifier), from].join("\n"));
    });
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

function isCommentLine(path, line) {
  if (HASH_COMMENT_FILE.test(path)) return HASH_COMMENT.test(line);
  return SLASH_COMMENT_FILE.test(path) && (SLASH_COMMENT.test(line) || SUPPRESSION.test(line));
}

/** 자리를 옮기거나 들여쓰기만 바꾼 주석은 더한 것이 아니다 */
function addsComment(root, from, to, files) {
  const changed = files
    .filter(({ generated, binary }) => !generated && !binary)
    .flatMap((file) => hunksOf(root, from, to, file).map((hunk) => ({ path: file.path, ...hunk })));
  const commentsIn = (side) =>
    changed.flatMap((hunk) => hunk[side].map((line) => line.trim()).filter((line) => isCommentLine(hunk.path, line)));
  return without(commentsIn("added"), commentsIn("removed")).length > 0;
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
  const comments = [
    addsComment(root, from, to, files) && "주석이나 lint 억제를 더했다",
    paths.includes(EXCEPTION_LIST) && "lint 예외 목록을 바꿨다",
  ];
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
    return { added: [], failed: error.message, models: [], costUsd: 0, ...error.spent };
  }
}
