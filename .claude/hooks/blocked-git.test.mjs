import { describe, expect, it } from "vitest";
import { deletesPrototype, sandboxedGitFix } from "./blocked-git.mjs";

describe("프로토타입 브랜치를 바로 지우는 호출인지", () => {
  it("git으로 proto/ 브랜치를 지우면 막는다", () => {
    for (const command of [
      "git branch -D proto/time-block",
      "git branch -d old proto/time-block",
      "git branch --delete --force proto/time-block",
      "git status && git branch -qD 'proto/time-block'",
      "git update-ref -d refs/heads/proto/time-block",
    ]) {
      expect(deletesPrototype(command), command).toBe(true);
    }
  });

  it("보거나 만드는 호출, 다른 브랜치를 지우는 호출은 막지 않는다", () => {
    for (const command of [
      "git branch --list 'proto/*'",
      "git branch proto/b proto/a",
      "git branch -D feat/prototype",
      "git branch -D old && git log proto/time-block",
      "git switch proto/time-block",
      "pnpm proto done 54",
    ]) {
      expect(deletesPrototype(command), command).toBe(false);
    }
  });
});

describe("샌드박스 안에서 반쯤만 되는 git 호출인지", () => {
  it("브랜치를 옮기는 git checkout을 막고 git switch를 알린다", () => {
    for (const command of [
      "git checkout main",
      "git checkout -b feat",
      "cd /x && git -C . checkout feat/y",
      "git checkout .",
      "git checkout -b feat origin/main",
      "git checkout --track origin/feat",
    ]) {
      expect(sandboxedGitFix(command), command).toContain("`git switch <브랜치>`");
    }
  });

  it("-u나 --set-upstream으로 추적 설정을 쓰는 push를 막고 -u 없는 push를 알린다", () => {
    for (const command of [
      "git push -u origin feat",
      "git push origin feat -u",
      "git push -fu origin feat",
      "git push --set-upstream origin feat",
      "git push --set-up origin feat",
      "GIT_TRACE=1 git push -u origin feat",
    ]) {
      expect(sandboxedGitFix(command), command).toContain("`git push origin <브랜치>`");
    }
  });

  it("원격 추적 브랜치에서 만들거나 --track을 준 git branch를 막고 --no-track을 알린다", () => {
    for (const command of [
      "git branch feat origin/main",
      "git branch -f feat origin/main",
      "git branch feat refs/remotes/origin/main",
      "git branch feat @{u}",
      "git branch --track feat main",
      "git branch -t feat main",
      "git branch --track=inherit feat main",
    ]) {
      expect(sandboxedGitFix(command), command).toContain("`git branch --no-track <브랜치> <시작점>`");
    }
  });

  it("파일을 되돌리는 checkout, -u 없는 push, 추적을 쓰지 않는 branch는 막지 않는다", () => {
    for (const command of [
      "git switch main",
      "git switch -c feat origin/main",
      "git checkout -- src/a.ts",
      "git checkout HEAD~1 -- src/a.ts",
      "git checkout HEAD src/a.ts",
      "git checkout origin/main src/a.ts src/b.ts",
      "git checkout --theirs src/a.ts",
      "git checkout",
      "git branch backup HEAD~3",
      "git branch feat main",
      "git branch -f feat main",
      "git branch feat chore/text-diet",
      "git restore --source=main --worktree -- src",
      "git push origin feat",
      "git push --force-with-lease origin feat",
      "git branch --no-track feat origin/main",
      "git branch feat",
      "git branch -d feat old",
      "git branch -m old new",
      "git branch --list 'feat*' 'fix*'",
    ]) {
      expect(sandboxedGitFix(command), command).toBeNull();
    }
  });

  it("그 낱말을 찾거나 적기만 하는 명령은 막지 않는다", () => {
    for (const command of [
      'grep -n "git checkout main" AGENTS.md',
      "rg 'git push -u origin' docs",
      "git log --oneline --grep checkout",
      "git grep -n 'git branch feat main'",
      'echo "git push -u origin x" > note.txt',
      "git status && grep -rn 'git checkout' .claude",
      "cat > msg.txt <<'EOF'\n막은 꼴:\ngit push -u origin feat\ngit checkout main\nEOF",
    ]) {
      expect(sandboxedGitFix(command), command).toBeNull();
    }
  });

  it("heredoc 본문은 건너뛰어도 그 뒤의 명령은 본다", () => {
    expect(sandboxedGitFix("cat > msg.txt <<'EOF'\n본문\nEOF\ngit checkout main")).toContain("`git switch <브랜치>`");
  });
});
