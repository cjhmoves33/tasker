import { describe, expect, it } from "vitest";
import { launchesAppWithoutDataDir, verdict } from "./excluded-alone.mjs";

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

  it("괄호나 중괄호로 감싼 예외 명령은 막는다", () => {
    expect(blocked("(gh pr view 1)")).toBe(true);
    expect(blocked("( pnpm dist )")).toBe(true);
    expect(blocked("(cd /x && pnpm dist)")).toBe(true);
    expect(blocked("{ gh pr view 1; }")).toBe(true);
    expect(blocked("( (gh pr view 1) )")).toBe(true);
    expect(blocked("{ (gh pr view 1); }")).toBe(true);
    expect(blocked("(git status)")).toBe(false);
  });

  it("heredoc 본문은 명령으로 보지 않는다", () => {
    expect(blocked("cat <<'EOF' > a.md\ngh pr view 1\nEOF")).toBe(false);
    expect(blocked("cat <<EOF > a.md\npnpm verify\nEOF")).toBe(false);
    expect(blocked("cat > a.md <<'END-MSG'\ngh pr view 1\nEND-MSG")).toBe(false);
    expect(blocked("cat <<'EOF' > a.md\n본문\nEOF\ngh pr view 1")).toBe(true);
    expect(blocked("cat <<EOF > a.md\nEOF\ngh pr view 1\ncat <<EOF\nx\nEOF")).toBe(true);
    expect(blocked("cat <<<EOF\ngh pr view 1\nEOF")).toBe(true);
    expect(blocked("gh pr comment 1 --body-file - <<'EOF'\ngh pr view 1\nEOF")).toBe(true);
  });

  it("따옴표나 주석 속의 << 는 heredoc으로 보지 않아, 뒤따르는 예외 명령을 막는다", () => {
    expect(blocked("echo '<<EOF'\ngh pr view 1\nEOF")).toBe(true);
    expect(blocked('grep -n "<<EOF" a.sh\ngh pr view 1\ncat <<EOF > b\n글\nEOF')).toBe(true);
    expect(blocked("# <<EOF 예시\ngh pr view 1\ncat <<EOF > b\n글\nEOF")).toBe(true);
    expect(blocked("echo \\<<EOF\ngh pr view 1\nEOF")).toBe(true);
  });

  it("주석 속의 따옴표는 문자열로 보지 않아, 뒤따르는 예외 명령을 막는다", () => {
    expect(blocked("# it's\ngh pr view 1")).toBe(true);
    expect(blocked("ls # it's\ngh pr view 1")).toBe(true);
    expect(blocked("gh pr view 1 # 확인")).toBe(false);
  });

  it("셸이 받는 heredoc 표시는 모두 알아본다", () => {
    expect(blocked("cat > a.md <<'END.MD'\ngh pr view 1\nEND.MD")).toBe(false);
    expect(blocked("cat > a.md <<\\EOF\ngh pr view 1\nEOF")).toBe(false);
    expect(blocked("cat <<A <<B\ngh pr view 1\nA\ngh pr view 2\nB")).toBe(false);
    expect(blocked("cat <<-EOF\n\tgh pr view 1\n\tEOF")).toBe(false);
    expect(blocked("git commit -m \"$(cat <<'EOF'\nit's\ngh pr view 1\nEOF\n)\"")).toBe(false);
    expect(blocked("git commit -m \"$(cat <<'EOF'\nit's\nEOF\n)\"\ngh pr view 1")).toBe(true);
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

describe("데이터 폴더를 정하지 않고 앱을 켜는 호출인지", () => {
  it("데이터 폴더를 정하지 않고 개발 서버나 Electron으로 앱을 켜면 막는다", () => {
    expect(launchesAppWithoutDataDir("pnpm dev")).toBe(true);
    expect(launchesAppWithoutDataDir("pnpm run dev")).toBe(true);
    expect(launchesAppWithoutDataDir("npm run dev -- --watch")).toBe(true);
    expect(launchesAppWithoutDataDir("cd /x && pnpm dev")).toBe(true);
    expect(launchesAppWithoutDataDir("pnpm exec electron-vite")).toBe(true);
    expect(launchesAppWithoutDataDir("npx electron-vite preview")).toBe(true);
    expect(launchesAppWithoutDataDir("node_modules/.bin/electron-vite dev --watch")).toBe(true);
    expect(launchesAppWithoutDataDir("pnpm exec electron out/main/index.js")).toBe(true);
  });

  it("감싸는 명령, 괄호, 다른 셸, 패키지 관리자 옵션 뒤에 둔 앱 실행도 막는다", () => {
    expect(launchesAppWithoutDataDir("nohup pnpm dev &")).toBe(true);
    expect(launchesAppWithoutDataDir("(pnpm dev)")).toBe(true);
    expect(launchesAppWithoutDataDir("(cd /x && pnpm dev)")).toBe(true);
    expect(launchesAppWithoutDataDir("sh -c 'pnpm dev'")).toBe(true);
    expect(launchesAppWithoutDataDir('bash -lc "cd /x && pnpm run dev"')).toBe(true);
    expect(launchesAppWithoutDataDir("env X=1 pnpm dev")).toBe(true);
    expect(launchesAppWithoutDataDir("time env -i electron-vite preview")).toBe(true);
    expect(launchesAppWithoutDataDir("pnpm --silent dev")).toBe(true);
    expect(launchesAppWithoutDataDir("pnpm -C /x run --silent dev")).toBe(true);
  });

  it("데이터 폴더를 정한 실행은 막지 않는다", () => {
    expect(launchesAppWithoutDataDir("TASKER_DATA_DIR=/tmp/x pnpm dev")).toBe(false);
    expect(launchesAppWithoutDataDir("export TASKER_DATA_DIR=/tmp/x; pnpm dev")).toBe(false);
  });

  it("앱을 켜지 않는 명령과 그 낱말을 찾기만 하는 명령은 막지 않는다", () => {
    expect(launchesAppWithoutDataDir("pnpm build")).toBe(false);
    expect(launchesAppWithoutDataDir("pnpm exec electron-vite build")).toBe(false);
    expect(launchesAppWithoutDataDir("pnpm dist")).toBe(false);
    expect(launchesAppWithoutDataDir("pnpm verify timeline")).toBe(false);
    expect(launchesAppWithoutDataDir("node .claude/skills/verify-tasker/driver.mjs out/capture/a")).toBe(false);
    expect(launchesAppWithoutDataDir('grep -n "pnpm dev" AGENTS.md')).toBe(false);
    expect(launchesAppWithoutDataDir("git log --oneline | grep electron")).toBe(false);
    expect(launchesAppWithoutDataDir("cat > note.txt <<EOF\npnpm dev\nEOF")).toBe(false);
    expect(launchesAppWithoutDataDir("sh -c 'pnpm build'")).toBe(false);
    expect(launchesAppWithoutDataDir("nohup pnpm verify timeline &")).toBe(false);
    expect(launchesAppWithoutDataDir("env X=1 pnpm --silent test")).toBe(false);
  });

  it("버전이나 도움말만 보는 Electron 호출은 막지 않는다", () => {
    expect(launchesAppWithoutDataDir("pnpm exec electron --version")).toBe(false);
    expect(launchesAppWithoutDataDir("electron-vite --help")).toBe(false);
    expect(launchesAppWithoutDataDir("npx electron-vite -v")).toBe(false);
    expect(launchesAppWithoutDataDir("pnpm exec electron --version out/main/index.js")).toBe(true);
  });
});
