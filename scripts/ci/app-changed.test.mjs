import { describe, expect, it } from "vitest";
import { appChanged } from "./app-changed.mjs";

describe("PR이 앱 코드를 바꿨는지(시나리오 전체를 돌릴지)", () => {
  it("앱 소스를 하나라도 바꾸면 돌린다", () => {
    expect(appChanged(["AGENTS.md", "src/shared/domain/apply.ts"])).toBe(true);
  });

  it("의존성, 빌드 설정, 앱에 들어가는 파일을 바꾸면 돌린다", () => {
    for (const file of [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "electron.vite.config.ts",
      "tsconfig.json",
      "resources/trayTemplate@2x.png",
    ]) {
      expect(appChanged(["docs/spec-v4.md", file]), file).toBe(true);
    }
  });

  it("확인 도구와 이 검사 자체를 바꾸면 돌린다", () => {
    for (const file of [
      ".claude/skills/verify-tasker/driver.mjs",
      ".claude/skills/verify-tasker/run-all.mjs",
      ".claude/skills/verify-tasker/features/timeline.md",
      "scripts/capture/seed.json",
      "scripts/capture/seed-calendar-more.json",
      ".github/workflows/verify.yml",
      "scripts/ci/app-changed.mjs",
    ]) {
      expect(appChanged(["AGENTS.md", file]), file).toBe(true);
    }
  });

  it("확인 스킬의 설명 문서, 화면 찍기 도구, 다른 CI 설정만 바꾸면 돌리지 않는다", () => {
    expect(
      appChanged([
        ".claude/skills/verify-tasker/SKILL.md",
        ".claude/settings.json",
        ".claude/hooks/excluded-alone.mjs",
        "scripts/capture/shot.sh",
        "scripts/pr-shots.sh",
        ".github/workflows/check.yml",
        ".github/dependabot.yml",
      ]),
    ).toBe(false);
  });

  it("이름만 닮은 다른 곳의 파일은 앱 코드가 아니다", () => {
    expect(
      appChanged([
        "docs/src/notes.md",
        "srcmap/a.ts",
        "docs/package.json",
        "scripts/capture/seed.json.bak",
        "scripts/capture/old/seed.json",
      ]),
    ).toBe(false);
  });

  it("바꾼 파일이 없으면 돌리지 않는다", () => {
    expect(appChanged([])).toBe(false);
  });

  it("문서만 바꾸면 돌리지 않는다", () => {
    expect(appChanged(["AGENTS.md", "GLOSSARY.md", "docs/spec-v4.md", "docs/adr/0008-x.md"])).toBe(false);
  });
});
