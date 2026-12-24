import { describe, expect, it } from "vitest";
import { bypassesGitHooks, deletesPrototype, sandboxedGitFix, skipsCommitCheck } from "./no-hook-bypass.mjs";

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

describe("git 훅을 건너뛰거나 끄는 호출인지", () => {
  it("push의 --no-verify와 그 줄임을 막는다", () => {
    expect(bypassesGitHooks("git push --no-verify origin feat")).toBe(true);
    expect(bypassesGitHooks("git push --no-veri origin feat")).toBe(true);
    expect(bypassesGitHooks("cd /x && /usr/bin/git push --no-verify origin feat")).toBe(true);
  });

  it("훅 폴더 설정(core.hooksPath)을 바꾸거나 지우는 호출을 막는다", () => {
    expect(bypassesGitHooks("git -c core.hooksPath=/dev/null push origin feat")).toBe(true);
    expect(bypassesGitHooks("git config core.hooksPath /tmp/none")).toBe(true);
    expect(bypassesGitHooks("git config --unset core.hooksPath")).toBe(true);
    expect(bypassesGitHooks("git config unset core.hooksPath")).toBe(true);
    expect(bypassesGitHooks("GIT_CONFIG_PARAMETERS=\"'core.hooksPath'='/dev/null'\" git push origin feat")).toBe(true);
    expect(bypassesGitHooks("GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hookspath GIT_CONFIG_VALUE_0=x git push")).toBe(
      true,
    );
  });

  it("다른 명령에 실어 넘기는 건너뛰기도 막는다", () => {
    expect(
      bypassesGitHooks("export GIT_CONFIG_PARAMETERS=\"'core.hooksPath'='/dev/null'\"; git push origin feat"),
    ).toBe(true);
    expect(bypassesGitHooks("sh -c 'git push --no-verify origin feat'")).toBe(true);
  });

  it("--no-verify 바로 뒤에 괄호, 따옴표, 리다이렉트가 붙어도 막는다", () => {
    for (const command of [
      "(git push --no-verify)",
      "(cd /x && git push --no-verify)",
      'echo "$(git push --no-verify)"',
      "echo `git push --no-verify`",
      "sh -c 'git push --no-verify'",
      'bash -lc "git push --no-verify"',
      "git push --no-verify>log",
    ]) {
      expect(bypassesGitHooks(command), command).toBe(true);
    }
    expect(bypassesGitHooks("(git push)")).toBe(false);
    expect(bypassesGitHooks("git merge --no-verify-signatures x")).toBe(false);
  });

  it("push의 --no-verify는 따옴표나 \\로 감싸도 막는다", () => {
    for (const command of [
      'git push "--no-verify"',
      "git push origin '--no-verif'",
      '(git push "--no-verify")',
      "git push \\--no-verify",
      "git push ''--no-verify",
    ]) {
      expect(bypassesGitHooks(command), command).toBe(true);
    }
  });

  it("훅 폴더 설정을 읽기만 하는 호출은 막지 않는다", () => {
    expect(bypassesGitHooks("git config --get core.hooksPath")).toBe(false);
    expect(bypassesGitHooks("git config core.hooksPath && git status")).toBe(false);
    expect(bypassesGitHooks("git config --local --get-all core.hookspath")).toBe(false);
  });

  it("git과 함께 있어도 그 단어를 찾기만 하는 명령은 막지 않는다", () => {
    expect(bypassesGitHooks("git config --list --local | grep -i hookspath")).toBe(false);
    expect(bypassesGitHooks("cd /x && git log --oneline -1 && grep -n hooksPath AGENTS.md")).toBe(false);
    expect(bypassesGitHooks("git status; rg --no-verify-cache .")).toBe(false);
    expect(bypassesGitHooks('grep -rn "git push --no-verify" .claude')).toBe(false);
    expect(bypassesGitHooks("git grep -n 'git push --no-verify'")).toBe(false);
    expect(bypassesGitHooks('git log --grep="--no-verify"')).toBe(false);
    expect(bypassesGitHooks('git commit -m "docs: explain --no-verify, etc"')).toBe(false);
  });

  it("평범한 git 호출과 git이 아닌 명령은 막지 않는다", () => {
    expect(bypassesGitHooks("git push origin chore/x")).toBe(false);
    expect(bypassesGitHooks('git commit -q -F "$TMPDIR/msg.txt"')).toBe(false);
    expect(bypassesGitHooks("pnpm test --no-verify-cache")).toBe(false);
    expect(bypassesGitHooks("gh pr create --head chore/x")).toBe(false);
  });
});

describe("커밋 전 pnpm check hook이 알아보지 못하는 커밋인지", () => {
  it("git과 commit 사이에 전역 옵션을 둔 커밋을 막는다", () => {
    expect(skipsCommitCheck("git -C /Users/x/repo commit -m a")).toBe(true);
    expect(skipsCommitCheck('git -C "/Users/x/my repo" commit -m a')).toBe(true);
    expect(skipsCommitCheck("git -c core.editor=true commit -m a")).toBe(true);
    expect(skipsCommitCheck("git --no-pager commit -m a")).toBe(true);
    expect(skipsCommitCheck("git --git-dir /x/.git --work-tree /x commit -m a")).toBe(true);
    expect(skipsCommitCheck("cd /x && git -C . commit -q -F msg.txt")).toBe(true);
  });

  it("경로를 붙인 git과 다른 셸에 넘긴 git의 커밋을 막는다", () => {
    expect(skipsCommitCheck("/usr/bin/git commit -m a")).toBe(true);
    expect(skipsCommitCheck("sh -c 'git commit -m a'")).toBe(true);
    expect(skipsCommitCheck("\\git commit -m a")).toBe(true);
  });

  it("hook이 알아보는 git commit과 커밋이 아닌 git 호출은 막지 않는다", () => {
    expect(skipsCommitCheck("git commit -m a")).toBe(false);
    expect(skipsCommitCheck('cd /x && git commit -q -F "$TMPDIR/msg.txt"')).toBe(false);
    expect(skipsCommitCheck("GIT_AUTHOR_DATE=now git commit --amend --no-edit")).toBe(false);
    expect(skipsCommitCheck("sh -c 'cd /x && git commit -m a'")).toBe(false);
    expect(skipsCommitCheck("git -C /x log --oneline commit")).toBe(false);
    expect(skipsCommitCheck("git -C /x status")).toBe(false);
    expect(skipsCommitCheck("git commit-tree HEAD^{tree} -m a")).toBe(false);
    expect(skipsCommitCheck("grep -n commit AGENTS.md")).toBe(false);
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
