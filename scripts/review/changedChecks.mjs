import { hunksOf, readAt } from "./materials.mjs";
import { bareLines, childrenOf, parse, without } from "./syntax.mjs";

export const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const SCENARIO_FILE = /^\.claude\/skills\/verify-tasker\/features\/[^/]+\.mjs$/;
export const EXCEPTION_LIST = "scripts/lint/exceptions.json";
// 검사와 관문을 이루는 파일
const RULE_FILES = [
  /^scripts\/check-[^/]*\.mjs$/,
  /^scripts\/(?:lint|review)\//,
  /^scripts\/verify-gate\.mjs$/,
  /^\.claude\/skills\/verify-tasker\/(?:driver|run-all)\.mjs$/,
  /^\.claude\/hooks\//,
  /^\.claude\/settings\.json$/,
  /^\.githooks\//,
  /^\.github\/workflows\//,
  /^\.oxlintrc\.json$/,
  /^knip\.jsonc$/,
  /^package\.json$/,
  /^tsconfig\.json$/,
  /^vite(?:st)?\.config\./,
  /^\.prettierignore$/,
  /^GLOSSARY\.md$/,
];
// check:terms가 규칙으로 읽는 줄
const GLOSSARY_RULE = /_검사_/;
const NUMBER = /\d[\d_]*(?:\.\d+)?/g;
// 무엇을 확인하는지가 아니라 시나리오 목록에 보일 안내다
const SCENARIO_NOTES = new Set(["title", "code"]);

const keyOf = (property) => property.key?.name ?? property.key?.value;

function testFunction(callee) {
  if (callee.type === "Identifier") return callee.name;
  if (callee.type === "MemberExpression") return testFunction(callee.object);
  if (callee.type === "CallExpression") return testFunction(callee.callee);
  if (callee.type === "TaggedTemplateExpression") return testFunction(callee.tag);
  return null;
}

function titleOf(text, node) {
  const [title] = node.arguments;
  if (title === undefined) return "이름 없음";
  return typeof title.value === "string" ? title.value : text.slice(title.start, title.end);
}

function testsIn(text, node, parents = []) {
  if (node.type === "CallExpression") {
    const called = testFunction(node.callee);
    if (called === "it" || called === "test") return [{ node, name: [...parents, titleOf(text, node)].join(" > ") }];
    if (called === "describe")
      return childrenOf(node).flatMap((c) => testsIn(text, c, [...parents, titleOf(text, node)]));
  }
  return childrenOf(node).flatMap((child) => testsIn(text, child, parents));
}

function scenariosIn(node) {
  if (node.type === "ObjectExpression") {
    const name = node.properties.find((property) => keyOf(property) === "name")?.value?.value;
    if (typeof name === "string" && node.properties.some((property) => keyOf(property) === "steps"))
      return [{ node, name }];
  }
  return childrenOf(node).flatMap(scenariosIn);
}

function scenarioNotes(program) {
  const exported = program.body.find((node) => node.type === "ExportDefaultDeclaration")?.declaration;
  return (exported?.properties ?? []).filter((property) => SCENARIO_NOTES.has(keyOf(property)));
}

const importLines = (text, imports) =>
  imports.flatMap((node) => [
    `import ${node.source.raw}`,
    ...node.specifiers.map(
      (specifier) => `import ${text.slice(specifier.start, specifier.end)} from ${node.source.raw}`,
    ),
  ]);

/** 검사는 이름으로 짝짓고 기록하니, 겹치면 번호를 붙여 하나가 다른 것을 덮지 않게 한다 */
function uniqueNames(items, scopeOf = () => "") {
  const used = new Set();
  return items.map((item) => {
    let name = item.name;
    for (let n = 2; used.has(`${scopeOf(item)}\n${name}`); n++) name = `${item.name} (${n})`;
    used.add(`${scopeOf(item)}\n${name}`);
    return { ...item, name };
  });
}

/** 파일 하나를 검사(테스트나 시나리오)들과, 검사들이 함께 쓰는 나머지 줄로 나눈다. 읽지 못하면 null */
function splitChecks(path, text) {
  const source = parse(path, text);
  if (source === null) return null;
  const isScenario = SCENARIO_FILE.test(path);
  const found = uniqueNames(isScenario ? scenariosIn(source.program) : testsIn(text, source.program));
  const checks = new Map(
    found.map(({ node, name }) => [
      name,
      { text: text.slice(node.start, node.end), bare: bareLines(source, node).join("\n") },
    ]),
  );
  // 이름 없이 실행만 하는 import는 코드를 더한 것과 같아 함께 쓰는 줄에 남긴다
  const imports = source.program.body.filter((node) => node.type === "ImportDeclaration" && node.specifiers.length > 0);
  const holes = [...found.map(({ node }) => node), ...imports, ...(isScenario ? scenarioNotes(source.program) : [])];
  const whole = { ...source.program, start: 0, end: text.length };
  // 검사를 들어낸 자리에는 쉼표나 세미콜론만 남는다
  const shared = bareLines(source, whole, holes).filter((line) => /[\p{L}\p{N}]/u.test(line));
  return { checks, shared, imports: importLines(text, imports) };
}

/** 함께 쓰는 줄은 더하기만 해도 기존 검사를 무르게 할 수 있어(가로채기, 먼저 돌려주기) 올린다. 이름을 더 가져온 것은 뺀다 */
function changedShared(file, old, now) {
  const removedImports = without(old.imports, now.imports);
  if (removedImports.length === 0 && old.shared.join("\n") === now.shared.join("\n")) return [];
  const removed = [...removedImports, ...without(old.shared, now.shared)];
  const addedImports = removedImports.length > 0 ? without(now.imports, old.imports) : [];
  const added = [...addedImports, ...without(now.shared, old.shared)];
  const isMoved = removed.length === 0 && added.length === 0;
  const [before, after] = isMoved ? [old.shared, now.shared] : [removed, added];
  return [{ file, name: "검사들이 함께 쓰는 코드", what: "바꿈", before: before.join("\n"), after: after.join("\n") }];
}

function changedInCheckFile(path, oldPath, before, after) {
  const old = splitChecks(oldPath, before);
  const now = splitChecks(path, after);
  if (old === null || now === null) return [{ file: path, name: "파일 전체", what: "바꿈", before, after }];
  const changed = [...old.checks].flatMap(([name, check]) => {
    const same = now.checks.get(name);
    if (same === undefined) return [{ file: path, name, what: "지움", before: check.text, after: "" }];
    return same.bare === check.bare ? [] : [{ file: path, name, what: "바꿈", before: check.text, after: same.text }];
  });
  return [...changed, ...changedShared(path, old, now)];
}

function raisedLimits(file, hunks) {
  const shape = (line) => line.trim().replace(NUMBER, "N");
  const numbers = (line) => (line.match(NUMBER) ?? []).map((number) => Number(number.replaceAll("_", "")));
  return hunks.flatMap(({ removed, added }) => {
    const left = [...added];
    return removed.flatMap((before) => {
      const at = left.findIndex((line) => shape(line) === shape(before));
      if (at === -1) return [];
      const [after] = left.splice(at, 1);
      const old = numbers(before);
      if (!numbers(after).some((number, i) => number > old[i])) return [];
      return [{ file, name: before.trim(), what: "한도를 올림", before: before.trim(), after: after.trim() }];
    });
  });
}

export function addedExceptions(before, after) {
  const entries = (text) => JSON.parse(text).map((entry) => JSON.stringify(entry));
  return without(entries(after), entries(before)).map((added) => {
    const { file, rule } = JSON.parse(added);
    return { file: EXCEPTION_LIST, name: `${file} ${rule}`, what: "예외를 더함", before: "", after: added };
  });
}

function changedInRuleFile(root, from, to, file, before, after) {
  const { path } = file;
  if (path === EXCEPTION_LIST) return addedExceptions(before, after);
  if (path === "package.json") {
    const [old, now] = [before, after].map((text) => JSON.stringify(JSON.parse(text).scripts, null, 2) ?? "");
    return old === now ? [] : [{ file: path, name: "scripts", what: "바꿈", before: old, after: now }];
  }
  const rule = { file: path, name: "검사 장치" };
  // git hook이나 CI 설정은 이름이나 실행 권한만 바꿔도 꺼진다
  if (before === after)
    return [{ ...rule, what: "이름이나 권한을 바꿈", before: file.oldPath, after: `${path} (내용은 그대로다)` }];
  const hunks = hunksOf(root, from, to, file).filter(
    ({ removed, added }) => path !== "GLOSSARY.md" || [...removed, ...added].some((line) => GLOSSARY_RULE.test(line)),
  );
  if (hunks.length === 0) return [];
  // 무엇을 느슨하게 했는지 모양만으로 가릴 수 없어 파일의 변경을 한 항목으로 올린다
  const linesIn = (side) => hunks.map((hunk) => hunk[side].join("\n")).join("\n…\n");
  const whole = { ...rule, what: "바꿈", before: linesIn("removed"), after: linesIn("added") };
  return [...raisedLimits(path, hunks), whole];
}

function kindOf(path) {
  if (TEST_FILE.test(path)) return "test";
  if (SCENARIO_FILE.test(path)) return "scenario";
  return RULE_FILES.some((pattern) => pattern.test(path)) ? "rule" : null;
}

function removedFile(path, oldPath, before) {
  const checks = kindOf(oldPath) === "rule" ? null : splitChecks(oldPath, before)?.checks;
  const count = checks ? ` (${checks.size}개)` : "";
  const listed = checks ? [...checks.keys()].join("\n") : before;
  const after = path === oldPath ? "" : `${path}로 옮겨 더는 돌지 않는다`;
  return { file: path, name: `파일 전체${count}`, what: "지움", before: listed, after };
}

function changedIn(root, from, to, file) {
  const { path, oldPath } = file;
  const kind = kindOf(oldPath);
  const before = kind === null ? null : readAt(root, from, oldPath);
  if (before === null) return [];
  const after = readAt(root, to, path);
  if (after === null || kindOf(path) !== kind) return [removedFile(path, oldPath, before)];
  if (kind === "rule") return changedInRuleFile(root, from, to, file, before, after);
  return changedInCheckFile(path, oldPath, before, after);
}

/**
 * 지우거나 바꾼 기존 테스트와 시나리오, 올린 한도, 더한 예외, 바꾼 검사 장치. 새로 더한 테스트와 시나리오는 빠진다.
 * @returns {{ file: string, name: string, what: string, before: string, after: string }[]}
 */
export function changedChecks(root, from, to, files) {
  return uniqueNames(
    files.flatMap((file) => changedIn(root, from, to, file)),
    ({ file }) => file,
  );
}
