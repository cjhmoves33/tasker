import { hunksOf, readAt } from "./materials.mjs";
import { bareText, childrenOf, parse, trimmedLines } from "./syntax.mjs";

export const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const SCENARIO_FILE = /^\.claude\/skills\/verify-tasker\/features\/[^/]+\.mjs$/;
const EXCEPTION_LIST = "scripts/lint/exceptions.json";
const LIMIT_FILES = [
  /^scripts\/check-[^/]*\.mjs$/,
  /^scripts\/(?:lint|review)\//,
  /^scripts\/verify-gate\.mjs$/,
  /^\.claude\/skills\/verify-tasker\/(?:driver|run-all)\.mjs$/,
  /^\.claude\/hooks\//,
  /^\.github\/workflows\//,
  /^\.oxlintrc\.json$/,
  /^knip\.jsonc$/,
];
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

// 가져오는 이름을 더하기만 한 것이 바꾼 것으로 잡히지 않게 이름마다 한 줄로 푼다
const importLines = (text, imports) =>
  imports.flatMap((node) => [
    `import ${node.source.raw}`,
    ...node.specifiers.map(
      (specifier) => `import ${text.slice(specifier.start, specifier.end)} from ${node.source.raw}`,
    ),
  ]);

/** 파일 하나를 검사(테스트나 시나리오)들과, 검사들이 함께 쓰는 나머지 줄로 나눈다. 읽지 못하면 null */
function splitChecks(path, text) {
  const source = parse(path, text);
  if (source === null) return null;
  const isScenario = SCENARIO_FILE.test(path);
  const found = isScenario ? scenariosIn(source.program) : testsIn(text, source.program);
  const checks = new Map();
  for (const { node, name } of found) {
    let unique = name;
    for (let n = 2; checks.has(unique); n++) unique = `${name} (${n})`;
    checks.set(unique, { text: text.slice(node.start, node.end), bare: bareText(source, node) });
  }
  const imports = source.program.body.filter((node) => node.type === "ImportDeclaration");
  const holes = [...found.map(({ node }) => node), ...imports, ...(isScenario ? scenarioNotes(source.program) : [])];
  // 검사를 들어낸 자리에는 쉼표나 세미콜론만 남는다
  const rest = trimmedLines(bareText(source, { start: 0, end: text.length }, holes)).filter((l) =>
    /[\p{L}\p{N}]/u.test(l),
  );
  return { checks, shared: [...importLines(text, imports), ...rest] };
}

function without(lines, others) {
  const left = [...others];
  return lines.filter((line) => {
    const at = left.indexOf(line);
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
}

function changedInCheckFile(path, oldPath, before, after) {
  const old = splitChecks(oldPath, before);
  if (after === null) {
    const count = old === null ? "" : ` (${old.checks.size}개)`;
    return [{ file: path, name: `파일 전체${count}`, what: "지움", before, after: "" }];
  }
  const now = splitChecks(path, after);
  if (old === null || now === null) return [{ file: path, name: "파일 전체", what: "바꿈", before, after }];
  const items = [];
  for (const [name, check] of old.checks) {
    const same = now.checks.get(name);
    if (same === undefined) items.push({ file: path, name, what: "지움", before: check.text, after: "" });
    else if (same.bare !== check.bare)
      items.push({ file: path, name, what: "바꿈", before: check.text, after: same.text });
  }
  const removed = without(old.shared, now.shared);
  if (removed.length > 0) {
    const added = without(now.shared, old.shared);
    const name = "검사들이 함께 쓰는 코드";
    items.push({ file: path, name, what: "바꿈", before: removed.join("\n"), after: added.join("\n") });
  }
  return items;
}

function raisedLimits(file, hunks) {
  const shape = (line) => line.trim().replace(NUMBER, "N");
  const numbers = (line) => (line.match(NUMBER) ?? []).map((number) => Number(number.replaceAll("_", "")));
  return hunks.flatMap(({ removed, added }) =>
    removed.flatMap((before) => {
      const after = added.find((line) => shape(line) === shape(before) && line.trim() !== before.trim());
      if (after === undefined) return [];
      const old = numbers(before);
      if (!numbers(after).some((number, i) => number > old[i])) return [];
      return [{ file, name: before.trim(), what: "한도를 올림", before: before.trim(), after: after.trim() }];
    }),
  );
}

function addedExceptions(before, after) {
  const listed = new Set(JSON.parse(before).map((entry) => JSON.stringify(entry)));
  return JSON.parse(after)
    .filter((entry) => !listed.has(JSON.stringify(entry)))
    .map((entry) => ({
      file: EXCEPTION_LIST,
      name: `${entry.file} ${entry.rule}`,
      what: "예외를 더함",
      before: "",
      after: JSON.stringify(entry),
    }));
}

const changedConfig = (file, what, hunks) =>
  hunks.map(({ removed, added }) => ({
    file,
    name: (removed[0] ?? added[0]).trim(),
    what,
    before: removed.join("\n"),
    after: added.join("\n"),
  }));

function changedIn(root, from, to, file) {
  const { path, oldPath, binary } = file;
  if (binary) return [];
  const before = readAt(root, from, oldPath);
  if (before === null) return [];
  const isCheck = [path, oldPath].some((name) => TEST_FILE.test(name) || SCENARIO_FILE.test(name));
  const after = readAt(root, to, path);
  if (isCheck) return changedInCheckFile(path, oldPath, before, after);
  if (!LIMIT_FILES.some((pattern) => pattern.test(path))) return [];
  if (after === null) return [{ file: path, name: "파일 전체", what: "지움", before, after: "" }];
  if (path === EXCEPTION_LIST) return addedExceptions(before, after);
  const hunks = hunksOf(root, from, to, file);
  if (path === "knip.jsonc")
    return changedConfig(
      path,
      "예외를 더함",
      hunks.filter(({ added }) => added.length > 0),
    );
  if (path === ".oxlintrc.json")
    return changedConfig(
      path,
      "규칙을 바꿈",
      hunks.filter(({ removed }) => removed.length > 0),
    );
  return raisedLimits(path, hunks);
}

/**
 * 지우거나 바꾼 기존 테스트와 시나리오, 올린 한도, 더한 예외. 새로 더하기만 한 것은 빠진다.
 * 리뷰어가 하나하나에 답해야 하는 목록이라 빠뜨리지 않는 쪽으로 뽑는다.
 * @returns {{ file: string, name: string, what: string, before: string, after: string }[]}
 */
export function changedChecks(root, from, to, files) {
  return files.flatMap((file) => changedIn(root, from, to, file));
}
