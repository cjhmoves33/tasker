import { describe, expect, it } from "vitest";
import { verdict } from "./excluded-alone.mjs";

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

  it("따옴표 안의 |, &&, ;, $( 는 명령을 나누지 않는다", () => {
    expect(blocked(`gh api repos/o/r/milestones --jq '.[] | "\\(.number) \\(.title)"'`)).toBe(false);
    expect(blocked(`gh issue comment 14 --body "a && b; c | d"`)).toBe(false);
    expect(blocked(`gh api x --jq '.body' -f q='$(no)'`)).toBe(false);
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
