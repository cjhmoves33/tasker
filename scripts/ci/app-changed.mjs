#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// 앱 코드의 범위(#30). 폴더는 /로 끝나 그 아래 전부이고, 그 밖의 항목은 저장소 루트에서 센 파일이다. *는 / 말고 아무 글자다.
// 앱과 의존성에 더해, 시나리오를 돌리는 확인 도구와 이 검사 자체도 넣는다. 고치면 시나리오가 여전히 도는지 봐야 한다.
const APP_PATHS = [
  "src/",
  "resources/",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "electron.vite.config.ts",
  "tsconfig.json",
  ".claude/skills/verify-tasker/driver.mjs",
  ".claude/skills/verify-tasker/run-all.mjs",
  ".claude/skills/verify-tasker/features/",
  "scripts/capture/seed*.json",
  ".github/workflows/verify.yml",
  "scripts/ci/app-changed.mjs",
];

const matchers = APP_PATHS.map((entry) => {
  if (entry.endsWith("/")) return (file) => file.startsWith(entry);
  const pattern = new RegExp(`^${entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`);
  return (file) => pattern.test(file);
});

/** @param {string} file 저장소 루트에서 센 경로 */
const isAppFile = (file) => matchers.some((matches) => matches(file));

/**
 * PR이 바꾼 파일 가운데 앱 코드가 있는가. 있으면 시나리오 전체를 돌린다.
 * @param {string[]} files 저장소 루트에서 센 경로
 */
export function appChanged(files) {
  return files.some(isAppFile);
}

// 사용: node scripts/ci/app-changed.mjs <기준 커밋>   기준 커밋과 HEAD의 공통 조상부터 HEAD까지 바뀐 파일로 판정한다.
// GitHub Actions에서는 결과를 단계 출력 app=true|false로 남긴다. git이 실패하면 오류로 끝나고, 검사는 시나리오를 돌리는 쪽으로 간다.
function main() {
  const base = process.argv[2];
  if (!base) {
    console.error("사용: node scripts/ci/app-changed.mjs <기준 커밋>");
    return 2;
  }
  // 이름을 바꾼 파일은 옛 경로와 새 경로를 모두 본다(앱 코드 밖으로 옮긴 것도 앱을 바꾼 것이다)
  const files = execFileSync("git", ["diff", "--name-only", "--no-renames", `${base}...HEAD`], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const appFiles = files.filter(isAppFile);
  const changed = appFiles.length > 0;
  console.log(
    changed
      ? `앱 코드가 바뀌어 시나리오 전체를 돌린다:\n${appFiles.map((file) => `  ${file}`).join("\n")}`
      : `앱 코드가 바뀌지 않아 시나리오를 건너뛴다(바뀐 파일 ${files.length}개).`,
  );
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `app=${changed}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
