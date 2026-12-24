import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  appChanged,
  commitFingerprint,
  fingerprint,
  scenarioState,
  startPassMark,
  workingTreeFingerprint,
} from "./pass-mark.mjs";

describe("앱 코드를 바꿨는지(시나리오 전체가 필요한지)", () => {
  it("앱 소스를 하나라도 바꾸면 돌린다", () => {
    expect(appChanged(["AGENTS.md", "src/shared/domain/apply.ts"])).toBe(true);
  });

  it("의존성, 빌드 설정, 앱에 들어가는 파일을 바꾸면 돌린다", () => {
    for (const file of [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "patches/@astryxdesign__richtext.patch",
      "electron.vite.config.ts",
      "tsconfig.json",
      "resources/trayTemplate@2x.png",
    ]) {
      expect(appChanged(["AGENTS.md", file]), file).toBe(true);
    }
  });

  it("시나리오를 돌리고 결과를 남기는 도구를 바꾸면 돌린다", () => {
    for (const file of [
      ".claude/skills/verify-tasker/driver.mjs",
      ".claude/skills/verify-tasker/run-all.mjs",
      ".claude/skills/verify-tasker/sandbox.mjs",
      ".claude/skills/verify-tasker/features/calendar.mjs",
      "scripts/capture/seed.json",
      "scripts/capture/seed-calendar-more.json",
      "scripts/pass-mark.mjs",
      "scripts/verify-pr.mjs",
    ]) {
      expect(appChanged(["AGENTS.md", file]), file).toBe(true);
    }
  });

  it("확인 스킬의 설명 문서, Claude Code의 설정과 훅, PR에 화면을 올리는 도구, CI 설정만 바꾸면 돌리지 않는다", () => {
    expect(
      appChanged([
        ".claude/skills/verify-tasker/SKILL.md",
        ".claude/settings.json",
        ".claude/hooks/excluded-alone.mjs",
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
    expect(appChanged(["AGENTS.md", "GLOSSARY.md", "docs/agents/x.md"])).toBe(false);
  });
});

describe("앱 코드의 지문(통과 표시와 커밋을 견주는 값)", () => {
  const app = [
    { path: "src/main/index.ts", blob: "a1" },
    { path: "package.json", blob: "b2" },
  ];

  it("앱 코드 밖의 파일이 달라도 같다(통과 뒤 문서만 고친 커밋)", () => {
    expect(fingerprint([...app, { path: "AGENTS.md", blob: "c3" }])).toBe(
      fingerprint([...app, { path: "AGENTS.md", blob: "d4" }, { path: "docs/new.md", blob: "e5" }]),
    );
  });

  it("앱 코드 파일 하나의 내용이 달라지면 다르다", () => {
    expect(fingerprint(app)).not.toBe(fingerprint([app[0], { path: "package.json", blob: "b3" }]));
  });

  it("앱 코드 파일이 생기거나 없어지면 다르다", () => {
    expect(fingerprint(app)).not.toBe(fingerprint([...app, { path: "src/new.ts", blob: "f6" }]));
    expect(fingerprint(app)).not.toBe(fingerprint([app[0]]));
  });

  it("같은 내용이 다른 경로로 옮겨 가면 다르다", () => {
    expect(fingerprint(app)).not.toBe(fingerprint([{ path: "src/main/moved.ts", blob: "a1" }, app[1]]));
  });

  it("파일 목록의 순서와는 상관없다", () => {
    expect(fingerprint(app)).toBe(fingerprint([app[1], app[0]]));
  });
});

describe("실제 git 저장소에서", () => {
  const roots = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  /** main에 앱 코드와 문서가 커밋된 저장소. origin/main은 그 커밋이다 */
  function repo() {
    const root = mkdtempSync(join(tmpdir(), "pass-mark-"));
    roots.push(root);
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    const write = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    const commit = (message) => {
      git("add", "-A");
      git("commit", "-q", "--no-gpg-sign", "-m", message);
      return git("rev-parse", "HEAD");
    };
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    write(".gitignore", "out/\n");
    write("src/a.ts", "export const a = 1;\n");
    write("package.json", "{}\n");
    write("AGENTS.md", "안내\n");
    const main = commit("처음");
    git("update-ref", "refs/remotes/origin/main", main);
    git("switch", "-q", "-c", "feat");
    return { root, git, write, commit, rm: (path) => rmSync(join(root, path)) };
  }

  it("같은 내용이면 작업 트리와 커밋의 지문이 같다", () => {
    const { root } = repo();
    expect(workingTreeFingerprint(root)).toBe(commitFingerprint("HEAD", root));
  });

  it("아직 git에 더하지 않은 새 앱 파일도 작업 트리 지문에 든다", () => {
    const { root, write, commit } = repo();
    write("src/new.ts", "export const n = 1;\n");
    expect(workingTreeFingerprint(root)).not.toBe(commitFingerprint("HEAD", root));
    commit("새 파일");
    expect(workingTreeFingerprint(root)).toBe(commitFingerprint("HEAD", root));
  });

  it("지운 앱 파일은 작업 트리 지문에서 빠진다", () => {
    const { root, rm, commit } = repo();
    rm("src/a.ts");
    expect(workingTreeFingerprint(root)).not.toBe(commitFingerprint("HEAD", root));
    commit("지운 파일");
    expect(workingTreeFingerprint(root)).toBe(commitFingerprint("HEAD", root));
  });

  const NEEDED = { kind: "needed" };
  const passed = (mark) => ({ kind: "passed", mark: expect.objectContaining(mark) });

  it("문서만 바꾼 커밋은 앱 코드가 main과 같다", () => {
    const { root, write, commit } = repo();
    write("AGENTS.md", "고친 안내\n");
    expect(scenarioState(commit("문서"), root)).toEqual({ kind: "same-as-main" });
  });

  it("앱 코드를 바꾼 커밋은 통과 표시가 생기기 전까지 돌려야 한다", () => {
    const { root, write, commit } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const sha = commit("앱");
    expect(scenarioState(sha, root)).toEqual(NEEDED);
    startPassMark(root).finish({ scenarios: 1, seconds: 2 });
    expect(scenarioState(sha, root)).toEqual(passed({ scenarios: 1, seconds: 2, retried: [] }));
  });

  it("이름이 한글인 앱 파일만 바꾼 커밋도 돌려야 한다", () => {
    const { root, git, write, commit } = repo();
    git("config", "core.quotePath", "true");
    write("src/한글.ts", "export const a = 1;\n");
    expect(scenarioState(commit("한글"), root)).toEqual(NEEDED);
  });

  it("앱 파일을 앱 코드 밖으로 옮긴 커밋도 돌려야 한다", () => {
    const { root, git, commit } = repo();
    git("mv", "src/a.ts", "a.ts");
    expect(scenarioState(commit("옮김"), root)).toEqual(NEEDED);
  });

  it("통과 뒤 문서만 고친 커밋은 통과한 것이고, 앱 코드를 고친 커밋은 다시 돌려야 한다", () => {
    const { root, write, commit } = repo();
    write("src/a.ts", "export const a = 2;\n");
    commit("앱");
    startPassMark(root).finish({ scenarios: 1, seconds: 1 });
    write("AGENTS.md", "고친 안내\n");
    expect(scenarioState(commit("문서"), root)).toEqual(passed({ scenarios: 1 }));
    write("src/a.ts", "export const a = 3;\n");
    expect(scenarioState(commit("앱 또"), root)).toEqual(NEEDED);
  });

  it("커밋하기 전에 통과한 앱 코드도 그대로 커밋했으면 통과한 것이다", () => {
    const { root, write, commit } = repo();
    write("src/a.ts", "export const a = 2;\n");
    startPassMark(root).finish({ scenarios: 1, seconds: 1 });
    expect(scenarioState(commit("앱"), root)).toEqual(passed({ scenarios: 1 }));
  });

  it("다시 돌려 통과한 시나리오는 통과 표시에 남고 원인을 가리라고 알린다", () => {
    const { root, write, commit } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const sha = commit("앱");
    const message = startPassMark(root).finish({ scenarios: 2, seconds: 1, retried: ["기능/시나리오"] });
    expect(message).toMatch(/다시 돌려 통과한 1개\(기능\/시나리오\)는 가끔만 나는 결함일 수 있다/);
    expect(scenarioState(sha, root)).toEqual(passed({ retried: ["기능/시나리오"] }));
    expect(startPassMark(root).finish({ scenarios: 2, seconds: 1 })).not.toMatch(/다시 돌려 통과한/);
    expect(scenarioState(sha, root)).toEqual(passed({ retried: [] }));
  });

  it("재어 둔 뒤 앱 코드가 바뀌면 통과 표시를 남기지 않는다", () => {
    const { root, write, commit } = repo();
    write("src/a.ts", "export const a = 2;\n");
    commit("앱");
    const mark = startPassMark(root);
    write("src/a.ts", "export const a = 3;\n");
    expect(mark.finish({ scenarios: 1, seconds: 1 })).toMatch(/남기지 않았다/);
    expect(scenarioState(commit("앱 또"), root)).toEqual(NEEDED);
  });
});
