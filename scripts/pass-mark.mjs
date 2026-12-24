// 앱 코드의 범위와 지문, 그리고 통과 표시. 통과 표시는 시나리오 전체를 통과한 앱 코드의 지문이고 out/verify/passed.json에 있다.
// 커밋이 아니라 내용으로 견주므로, 통과한 뒤 문서만 고친 커밋에는 시나리오를 다시 돌리지 않아도 된다.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
// out/은 git이 무시하고 빌드가 지우지 않는다. 이 맥에만 있다
const markFile = (root) => join(root, "out/verify/passed.json");

// 앱 코드의 범위. 폴더는 /로 끝나 그 아래 전부이고, 그 밖의 항목은 저장소 루트에서 센 파일이다. *는 / 말고 아무 글자다.
// 앱과 의존성에 더해, 시나리오를 돌리고 결과를 남기는 도구도 넣는다. 고치면 시나리오가 여전히 도는지 봐야 한다.
const APP_PATHS = [
  "src/",
  "resources/",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "patches/",
  "electron.vite.config.ts",
  "tsconfig.json",
  ".claude/skills/verify-tasker/driver.mjs",
  ".claude/skills/verify-tasker/run-all.mjs",
  ".claude/skills/verify-tasker/sandbox.mjs",
  ".claude/skills/verify-tasker/features/",
  "scripts/capture/seed*.json",
  "scripts/pass-mark.mjs",
  "scripts/verify-pr.mjs",
];

const matchers = APP_PATHS.map((entry) => {
  if (entry.endsWith("/")) return (file) => file.startsWith(entry);
  const pattern = new RegExp(`^${entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`);
  return (file) => pattern.test(file);
});

/** @param {string} file 저장소 루트에서 센 경로 */
const isAppFile = (file) => matchers.some((matches) => matches(file));

/**
 * 바꾼 파일 가운데 앱 코드가 있는가. 있으면 시나리오 전체가 필요하다.
 * @param {string[]} files 저장소 루트에서 센 경로
 */
export function appChanged(files) {
  return files.some(isAppFile);
}

/**
 * 앱 코드의 지문. 앱 코드 파일의 경로와 내용(git blob 해시)만으로 정해서, 앱 코드 밖의 파일이나 커밋이 달라도 같다.
 * @param {{ path: string, blob: string }[]} files
 */
export function fingerprint(files) {
  const entries = files
    .filter((file) => isAppFile(file.path))
    .map((file) => `${file.blob} ${file.path}`)
    .sort();
  return createHash("sha256").update(entries.join("\n")).digest("hex");
}

const git = (root, args, input) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024 });
const split = (text, separator = "\n") => text.split(separator).filter(Boolean);

/** 작업 트리의 앱 코드 지문. 커밋하지 않은 변경과 아직 git에 더하지 않은 파일도 센다(시나리오가 돈 그대로) */
export function workingTreeFingerprint(root = ROOT) {
  const paths = [...new Set(split(git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]), "\0"))];
  const present = paths.filter((path) => isAppFile(path) && existsSync(join(root, path)));
  const blobs = present.length > 0 ? split(git(root, ["hash-object", "--stdin-paths"], `${present.join("\n")}\n`)) : [];
  return fingerprint(present.map((path, i) => ({ path, blob: blobs[i] })));
}

/** 커밋의 앱 코드 지문 */
export function commitFingerprint(commit, root = ROOT) {
  const files = split(git(root, ["ls-tree", "-r", "-z", "--full-tree", commit]), "\0").map((entry) => {
    const tab = entry.indexOf("\t");
    return { path: entry.slice(tab + 1), blob: entry.slice(0, tab).split(" ")[2] };
  });
  return fingerprint(files);
}

/**
 * 앱을 빌드하기 전에 부르고, 빌드한 뒤 measure를, 시나리오 전체를 통과한 뒤 finish를 부른다.
 * 그때마다 앱 코드를 재어 모두 같을 때만 통과 표시를 남긴다. 빌드하는 동안 고쳤다가 되돌려도 앱은 고친 코드일 수 있다.
 */
export function startPassMark(root = ROOT) {
  const measured = new Set();
  const measure = () => {
    measured.add(workingTreeFingerprint(root));
  };
  measure();
  return {
    measure,
    /**
     * @param {{ scenarios: number, seconds: number, retried?: string[] }} result retried: 다시 돌려 통과한 <기능>/<시나리오>
     * @returns {string} 남겼는지 알리는 문장
     */
    finish({ scenarios, seconds, retried = [] }) {
      measure();
      if (measured.size > 1) {
        return "빌드하거나 시나리오를 도는 동안 앱 코드가 바뀌어 통과 표시를 남기지 않았다. 다시 돌려야 한다.";
      }
      const file = markFile(root);
      mkdirSync(dirname(file), { recursive: true });
      const mark = { fingerprint: [...measured][0], scenarios, seconds, retried, at: new Date().toISOString() };
      writeFileSync(file, `${JSON.stringify(mark, null, 2)}\n`);
      return `통과 표시를 남겼다(out/verify/passed.json). pnpm verify:pr은 이 앱 코드의 시나리오를 다시 돌리지 않는다.${retriedNotice(retried)}`;
    },
  };
}

/** 다시 돌려 통과한 시나리오는 가끔만 나는 결함일 수 있어 원인을 가리게 알린다 */
function retriedNotice(retried) {
  if (retried.length === 0) return "";
  return `\n다시 돌려 통과한 ${retried.length}개(${retried.join(", ")})는 가끔만 나는 결함일 수 있다. 처음 증거(<시나리오>.first/)로 원인을 가려 PR 설명에 적는다.`;
}

function readMark(root) {
  try {
    return JSON.parse(readFileSync(markFile(root), "utf8"));
  } catch {
    return null;
  }
}

/** main과 갈라진 자리부터 바뀐 파일. 이름을 바꾼 파일은 옛 경로와 새 경로를 모두 본다(앱 코드 밖으로 옮긴 것도 앱을 바꾼 것이다) */
function changedFiles(commit, root) {
  return split(git(root, ["diff", "--name-only", "-z", "--no-renames", `origin/main...${commit}`]), "\0");
}

/**
 * 커밋 하나에 시나리오 전체가 필요한가.
 * @returns {{ kind: "same-as-main" } | { kind: "passed", mark: { scenarios: number, seconds: number, retried: string[] } } | { kind: "needed" }}
 *   same-as-main: 앱 코드가 main과 같다, passed: 이 앱 코드로 이미 통과했다(mark는 통과 표시), needed: 돌려야 한다
 */
export function scenarioState(commit, root) {
  if (!appChanged(changedFiles(commit, root))) return { kind: "same-as-main" };
  const mark = readMark(root);
  return mark?.fingerprint === commitFingerprint(commit, root) ? { kind: "passed", mark } : { kind: "needed" };
}
