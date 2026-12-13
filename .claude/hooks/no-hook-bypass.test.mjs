import { describe, expect, it } from "vitest";
import { bypassesGitHooks } from "./no-hook-bypass.mjs";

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

  it("훅 폴더 설정을 읽기만 하는 호출은 막지 않는다", () => {
    expect(bypassesGitHooks("git config --get core.hooksPath")).toBe(false);
    expect(bypassesGitHooks("git config core.hooksPath && git status")).toBe(false);
    expect(bypassesGitHooks("git config --local --get-all core.hookspath")).toBe(false);
  });

  it("git과 함께 있어도 그 단어를 찾기만 하는 명령은 막지 않는다", () => {
    expect(bypassesGitHooks("git config --list --local | grep -i hookspath")).toBe(false);
    expect(bypassesGitHooks("cd /x && git log --oneline -1 && grep -n hooksPath AGENTS.md")).toBe(false);
    expect(bypassesGitHooks("git status; rg --no-verify-cache .")).toBe(false);
  });

  it("평범한 git 호출과 git이 아닌 명령은 막지 않는다", () => {
    expect(bypassesGitHooks("git push origin chore/x")).toBe(false);
    expect(bypassesGitHooks('git commit -q -F "$TMPDIR/msg.txt"')).toBe(false);
    expect(bypassesGitHooks("pnpm test --no-verify-cache")).toBe(false);
    expect(bypassesGitHooks("gh pr create --head chore/x")).toBe(false);
  });
});
