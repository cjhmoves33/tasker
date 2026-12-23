import { describe, expect, it } from "vitest";
import { launchesAppOnRealData, verdict } from "./excluded-alone.mjs";

// 이 저장소의 .claude/settings.json sandbox.excludedCommands와 같은 모양
const PATTERNS = [
  "pnpm install *",
  "pnpm verify *",
  "pnpm dist",
  "node .claude/skills/verify-tasker/driver.mjs *",
  "gh *",
  "git switch *",
];

const blocked = (command) => verdict(command, PATTERNS) !== null;

describe("샌드박스 예외 명령을 단독으로 쓰는지", () => {
  it("예외 명령을 단독으로 쓰면 통과시킨다", () => {
    expect(blocked("pnpm verify completed")).toBe(false);
    expect(blocked("pnpm verify")).toBe(false);
    expect(blocked("pnpm dist")).toBe(false);
    expect(blocked("git switch main")).toBe(false);
    expect(blocked("gh pr checks 21 --watch --interval 15")).toBe(false);
    expect(blocked("node .claude/skills/verify-tasker/driver.mjs out/verify/x 'click-text:a | b' 'see:c && d'")).toBe(
      false,
    );
  });

  it("따옴표 안의 |, &&, ;, >, ${ 는 예외를 깨지 않는다", () => {
    expect(blocked(`gh api repos/o/r/milestones --jq '.[] | "\\(.number) \\(.title)"'`)).toBe(false);
    expect(blocked(`gh issue comment 14 --body "a && b; c | d"`)).toBe(false);
    expect(blocked("gh api x --jq '\"a > b ${x}\"'")).toBe(false);
  });

  it("백틱과 $( 는 작은따옴표 안이나 \\ 뒤에 있어도 막는다", () => {
    expect(blocked("node .claude/skills/verify-tasker/driver.mjs out/verify/x 'eval:`a`'")).toBe(true);
    expect(blocked("node .claude/skills/verify-tasker/driver.mjs out/verify/x 'eval:\"$(a)\"'")).toBe(true);
    expect(blocked("gh pr comment 1 --body 'a `b`'")).toBe(true);
    expect(blocked('gh pr comment 1 --body "a \\`b\\`"')).toBe(true);
    expect(blocked("git log --grep '`x`'")).toBe(false);
  });

  it("fd 복제(2>&1)는 예외를 깨지 않는다", () => {
    expect(blocked("pnpm install --frozen-lockfile 2>&1")).toBe(false);
  });

  it("예외 명령끼리만 이은 것은 통과시킨다", () => {
    expect(blocked("gh pr view 20 && gh pr view 21")).toBe(false);
  });

  it("예외가 아닌 명령과 이으면 막는다", () => {
    expect(blocked("pnpm verify completed 2>&1 | tail -6")).toBe(true);
    expect(blocked("gh api x | jq .name")).toBe(true);
    expect(blocked("gh api x --jq .description; echo ===; gh issue view 13")).toBe(true);
    expect(blocked("git switch main && git pull")).toBe(true);
    expect(blocked("pnpm build && pnpm verify timeline")).toBe(true);
    expect(blocked("pnpm verify &\nsleep 1")).toBe(true);
  });

  it("cd, 파일로 보내는 리다이렉트, heredoc, 명령 치환, 앞에 붙인 환경 변수는 막는다", () => {
    expect(blocked("cd /tmp && gh repo view")).toBe(true);
    expect(blocked("pnpm verify > out.log")).toBe(true);
    expect(blocked("pnpm verify 2>/dev/null")).toBe(true);
    expect(blocked("gh issue create --body-file - <<'EOF'\n본문\nEOF")).toBe(true);
    expect(blocked('gh issue comment 1 --body "$(cat note.md)"')).toBe(true);
    expect(blocked("TASKER_DATA_DIR=/tmp/x pnpm verify")).toBe(true);
  });

  it("예외 명령이 없으면 무엇이든 통과시킨다", () => {
    expect(blocked("git status --short | head")).toBe(false);
    expect(blocked("cd src && grep -rn 'gh ' . > /tmp/x")).toBe(false);
    expect(blocked("ghost-tool run && pnpm build")).toBe(false);
    expect(blocked("git switch-branch x && ls")).toBe(false);
  });

  it("막을 때 어느 명령이 왜 막혔는지 돌려준다", () => {
    expect(verdict("pnpm verify completed | tail -6", PATTERNS)).toEqual({
      command: "pnpm verify completed",
      reasons: ["예외가 아닌 명령(tail)"],
    });
    expect(verdict("TASKER_DATA_DIR=/tmp/x pnpm verify", PATTERNS)).toEqual({
      command: "TASKER_DATA_DIR=/tmp/x pnpm verify",
      reasons: ["앞에 붙인 환경 변수"],
    });
  });
});

describe("실제 데이터 폴더로 앱을 켜는 호출인지", () => {
  it("데이터 폴더를 정하지 않고 개발 서버나 Electron으로 앱을 켜면 막는다", () => {
    expect(launchesAppOnRealData("pnpm dev")).toBe(true);
    expect(launchesAppOnRealData("pnpm run dev")).toBe(true);
    expect(launchesAppOnRealData("npm run dev -- --watch")).toBe(true);
    expect(launchesAppOnRealData("cd /x && pnpm dev")).toBe(true);
    expect(launchesAppOnRealData("pnpm exec electron-vite")).toBe(true);
    expect(launchesAppOnRealData("npx electron-vite preview")).toBe(true);
    expect(launchesAppOnRealData("node_modules/.bin/electron-vite dev --watch")).toBe(true);
    expect(launchesAppOnRealData("pnpm exec electron out/main/index.js")).toBe(true);
  });

  it("감싸는 명령, 괄호, 다른 셸, 패키지 관리자 옵션 뒤에 둔 앱 실행도 막는다", () => {
    expect(launchesAppOnRealData("nohup pnpm dev &")).toBe(true);
    expect(launchesAppOnRealData("(pnpm dev)")).toBe(true);
    expect(launchesAppOnRealData("(cd /x && pnpm dev)")).toBe(true);
    expect(launchesAppOnRealData("sh -c 'pnpm dev'")).toBe(true);
    expect(launchesAppOnRealData('bash -lc "cd /x && pnpm run dev"')).toBe(true);
    expect(launchesAppOnRealData("env X=1 pnpm dev")).toBe(true);
    expect(launchesAppOnRealData("time env -i electron-vite preview")).toBe(true);
    expect(launchesAppOnRealData("pnpm --silent dev")).toBe(true);
    expect(launchesAppOnRealData("pnpm -C /x run --silent dev")).toBe(true);
  });

  it("데이터 폴더를 정한 실행은 막지 않는다", () => {
    expect(launchesAppOnRealData("TASKER_DATA_DIR=/tmp/x pnpm dev")).toBe(false);
    expect(launchesAppOnRealData("export TASKER_DATA_DIR=/tmp/x; pnpm dev")).toBe(false);
  });

  it("앱을 켜지 않는 명령과 그 낱말을 찾기만 하는 명령은 막지 않는다", () => {
    expect(launchesAppOnRealData("pnpm build")).toBe(false);
    expect(launchesAppOnRealData("pnpm exec electron-vite build")).toBe(false);
    expect(launchesAppOnRealData("pnpm dist")).toBe(false);
    expect(launchesAppOnRealData("pnpm verify timeline")).toBe(false);
    expect(launchesAppOnRealData("node .claude/skills/verify-tasker/driver.mjs out/capture/a")).toBe(false);
    expect(launchesAppOnRealData('grep -n "pnpm dev" AGENTS.md')).toBe(false);
    expect(launchesAppOnRealData("git log --oneline | grep electron")).toBe(false);
    expect(launchesAppOnRealData("cat > note.txt <<EOF\npnpm dev\nEOF")).toBe(false);
    expect(launchesAppOnRealData("sh -c 'pnpm build'")).toBe(false);
    expect(launchesAppOnRealData("nohup pnpm verify timeline &")).toBe(false);
    expect(launchesAppOnRealData("env X=1 pnpm --silent test")).toBe(false);
  });

  it("버전이나 도움말만 보는 Electron 호출은 막지 않는다", () => {
    expect(launchesAppOnRealData("pnpm exec electron --version")).toBe(false);
    expect(launchesAppOnRealData("electron-vite --help")).toBe(false);
    expect(launchesAppOnRealData("npx electron-vite -v")).toBe(false);
    expect(launchesAppOnRealData("pnpm exec electron --version out/main/index.js")).toBe(true);
  });
});
