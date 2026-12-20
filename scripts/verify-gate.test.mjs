import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  appChanged,
  commitFingerprint,
  fingerprint,
  pushesAppCode,
  issueNumbers,
  prePushProblems,
  pushNotice,
  pushProblem,
  startPassMark,
  unverifiedAppFiles,
  workingTreeFingerprint,
} from "./verify-gate.mjs";

const REVIEW = {
  issues: [96],
  numbers: [96],
  reviews: [],
  rebutted: [],
  minor: [],
  unclear: [],
  chooserFailed: null,
  resumed: 0,
  models: ["claude-opus-5-5"],
  costUsd: 1.5,
};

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
      "electron.vite.config.js",
      "tsconfig.json",
      "resources/trayTemplate@2x.png",
    ]) {
      expect(appChanged(["AGENTS.md", file]), file).toBe(true);
    }
  });

  it("시나리오를 돌리는 확인 도구와 이 장치를 바꾸면 돌린다", () => {
    for (const file of [
      ".claude/skills/verify-tasker/driver.mjs",
      ".claude/skills/verify-tasker/run-all.mjs",
      ".claude/skills/verify-tasker/features/timeline.mjs",
      "scripts/capture/seed.json",
      "scripts/capture/seed-calendar-more.json",
      "scripts/verify-gate.mjs",
      ".githooks/pre-push",
      ".claude/hooks/no-hook-bypass.mjs",
      ".claude/hooks/excluded-alone.mjs",
    ]) {
      expect(appChanged(["AGENTS.md", file]), file).toBe(true);
    }
  });

  it("검사와 그 설정, 리뷰를 돌리는 코드만 바꿔도 돌린다", () => {
    for (const file of [
      "scripts/check-text.mjs",
      "scripts/check-text.test.mjs",
      "scripts/lint/exceptions.json",
      "scripts/review/prompts.mjs",
      "vite.config.ts",
      "vitest.config.mjs",
      ".oxlintrc.json",
      "knip.jsonc",
      ".claude/settings.json",
      ".claude/hooks/excluded-alone.test.mjs",
      ".github/workflows/check.yml",
    ]) {
      expect(appChanged(["AGENTS.md", file]), file).toBe(true);
    }
  });

  it("확인 스킬의 설명 문서, PR에 화면을 올리는 도구, Dependabot 설정만 바꾸면 돌리지 않는다", () => {
    expect(appChanged([".claude/skills/verify-tasker/SKILL.md", "scripts/pr-shots.sh", ".github/dependabot.yml"])).toBe(
      false,
    );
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

describe("앱 코드의 지문(통과 표시와 push하는 커밋을 견주는 값)", () => {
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

describe("push를 막을지", () => {
  const app = ["docs/a.md", "src/main/index.ts"];

  it("앱 코드를 바꾸지 않은 push는 통과 표시가 없어도 막지 않는다", () => {
    expect(pushProblem({ changed: ["AGENTS.md", "docs/a.md"], pushedPrint: "x", passedPrint: null })).toBeNull();
  });

  it("앱 코드를 바꿨는데 통과 표시가 없으면 막는다", () => {
    expect(pushProblem({ changed: app, pushedPrint: "x", passedPrint: null })).toMatch(/통과 표시가 없/);
  });

  it("push하는 앱 코드가 통과한 앱 코드와 같으면 막지 않는다", () => {
    expect(pushProblem({ changed: app, pushedPrint: "x", passedPrint: "x" })).toBeNull();
  });

  it("push하는 앱 코드가 통과한 앱 코드와 다르면 막는다", () => {
    expect(pushProblem({ changed: app, pushedPrint: "x", passedPrint: "y" })).toMatch(/다르다/);
  });
});

describe("실제 git 저장소에서", () => {
  const roots = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  /** main에 앱 코드와 문서가 커밋된 저장소. origin/main은 그 커밋이다 */
  function repo() {
    const root = mkdtempSync(join(tmpdir(), "verify-gate-"));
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
    const pushLine = (sha) => `refs/heads/feat ${sha} refs/heads/feat ${"0".repeat(40)}\n`;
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
    return { root, git, write, commit, pushLine, rm: (path) => rmSync(join(root, path)) };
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

  it("문서만 바꾼 push는 통과 표시가 없어도 막지 않는다", () => {
    const { root, write, commit, pushLine } = repo();
    write("AGENTS.md", "고친 안내\n");
    expect(prePushProblems(pushLine(commit("문서")), { root })).toEqual([]);
  });

  it("앱 코드를 바꾼 push는 통과 표시가 생기기 전까지 막는다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const sha = commit("앱");
    expect(prePushProblems(pushLine(sha), { root })).toEqual([
      { ref: "refs/heads/feat", problem: expect.stringMatching(/통과 표시가 없/), files: ["src/a.ts"] },
    ]);
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: REVIEW });
    expect(prePushProblems(pushLine(sha), { root })).toEqual([]);
  });

  it("통과 뒤 문서만 고친 커밋은 그대로 push되고, 앱 코드를 고친 커밋은 막는다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    commit("앱");
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: REVIEW });
    write("AGENTS.md", "고친 안내\n");
    expect(prePushProblems(pushLine(commit("문서")), { root })).toEqual([]);
    write("src/a.ts", "export const a = 3;\n");
    const [blocked] = prePushProblems(pushLine(commit("앱 또")), { root });
    expect(blocked.problem).toMatch(/다르다/);
  });

  it("커밋하기 전에 통과한 앱 코드도 그대로 커밋했으면 push된다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: REVIEW });
    expect(prePushProblems(pushLine(commit("앱")), { root })).toEqual([]);
  });

  it("원격 브랜치를 지우는 push는 보지 않는다", () => {
    const { root } = repo();
    expect(prePushProblems(`(delete) ${"0".repeat(40)} refs/heads/old ${"1".repeat(40)}\n`, { root })).toEqual([]);
  });

  it("다시 돌려 통과한 시나리오는 push를 막지 않되 통과 표시에 남아 원인을 가리라고 알린다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const sha = commit("앱");
    const message = startPassMark(root).finish({
      scenarios: 2,
      seconds: 1,
      retried: ["기능/시나리오"],
      review: REVIEW,
    });
    expect(message).toMatch(/다시 돌려 통과한 1개\(기능\/시나리오\)는 가끔만 나는 결함일 수 있다/);
    expect(pushNotice(root)).toMatch(/기능\/시나리오/);
    expect(prePushProblems(pushLine(sha), { root })).toEqual([]);
    expect(startPassMark(root).finish({ scenarios: 2, seconds: 1 })).not.toMatch(/다시 돌려/);
    expect(pushNotice(root)).toBe("");
  });

  it("리뷰 결과, 반박한 지적, 막지 않은 낮은 지적, 판단 못 한 검사가 통과 표시에 남아 push할 때 PR에 적을 글로 보인다", () => {
    const { root, write } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const place = { kind: "basic", file: "src/a.ts", line: 3 };
    const review = {
      ...REVIEW,
      reviews: [{ kind: "basic", reasons: [{ by: "규칙", why: "늘 한다" }], found: 2, fixed: 1, rebutted: 1 }],
      rebutted: [{ ...place, id: 2, title: "틀린 지적", reason: "재현되지 않는다" }],
      minor: [{ ...place, id: 4, title: "사소한 지적" }],
      unclear: [{ file: "src/a.test.ts", name: "최소 폭", reason: "요구 사항이 모호하다" }],
    };
    const message = startPassMark(root).finish({ scenarios: 2, seconds: 1, review });
    for (const text of [message, pushNotice(root)]) {
      expect(text).toContain("이슈 #96, claude-opus-5-5, 예상 $1.5");
      expect(text).toContain("기본(규칙: 늘 한다): 지적 2, 고침 1, 반박 1");
      expect(text).toContain("[2] src/a.ts:3 틀린 지적 → 재현되지 않는다");
      expect(text).toContain("막지 않은 낮은 지적:\n  - [4] src/a.ts:3 사소한 지적");
      expect(text).toContain("최소 폭 (src/a.test.ts): 요구 사항이 모호하다");
    }
  });

  it("main과 견줘 앱 코드를 바꾸고 통과하지 않은 동안에만 확인할 앱 코드가 있다", () => {
    const { root, write, commit } = repo();
    write("AGENTS.md", "고친 안내\n");
    expect(unverifiedAppFiles(root)).toEqual([]);
    write("src/a.ts", "export const a = 2;\n");
    commit("앱");
    write("src/new.ts", "export const n = 1;\n");
    expect(unverifiedAppFiles(root)).toEqual(["src/a.ts", "src/new.ts"]);
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: REVIEW });
    expect(unverifiedAppFiles(root)).toEqual([]);
    write("src/a.ts", "export const a = 3;\n");
    expect(unverifiedAppFiles(root)).toEqual(["src/a.ts", "src/new.ts"]);
  });

  it("이름이 한글인 앱 파일도 앱 코드로 본다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/한글.ts", "export const a = 1;\n");
    expect(unverifiedAppFiles(root)).toEqual(["src/한글.ts"]);
    expect(prePushProblems(pushLine(commit("한글")), { root })).toHaveLength(1);
  });

  it("리뷰 없이 남은 통과 표시는 통과한 것으로 치지 않는다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const sha = commit("앱");
    startPassMark(root).finish({ scenarios: 1, seconds: 1 });
    expect(prePushProblems(pushLine(sha), { root })[0].problem).toMatch(/리뷰의 통과 표시가 없다/);
    expect(unverifiedAppFiles(root)).toEqual(["src/a.ts"]);
  });

  it("이슈 번호는 커밋 메시지 어디에 적어도 찾고, 다른 말에 붙은 것은 번호로 보지 않는다", () => {
    const { root, write, commit } = repo();
    write("src/a.ts", "export const a = 2;\n");
    commit("feat: 일함 (#96), a&#123; x/y#12\n\n이슈 #97을 닫는다");
    expect(issueNumbers(root, "main")).toEqual([96, 97]);
  });

  it("이슈 없이 리뷰한 뒤 커밋에 이슈 번호를 적으면, 다시 리뷰하기 전까지 push를 막는다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: { ...REVIEW, issues: [], numbers: [] } });
    const line = pushLine(commit("feat: 일함 (#96)"));
    expect(prePushProblems(line, { root })[0].problem).toMatch(/요구 사항과 견주지 못했다/);
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: { ...REVIEW, issues: [], numbers: [96] } });
    expect(prePushProblems(line, { root })).toEqual([]);
  });

  it("PR에 적을 글은 앱 코드를 바꾼 push에서만 알린다", () => {
    const { root, git, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const passed = commit("앱");
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review: REVIEW });
    expect(pushesAppCode(pushLine(passed), { root })).toBe(true);
    git("switch", "-q", "-c", "docs", "main");
    write("AGENTS.md", "고친 안내\n");
    expect(pushesAppCode(pushLine(commit("문서")), { root })).toBe(false);
    expect(pushesAppCode(`(delete) ${"0".repeat(40)} refs/heads/old ${passed}\n`, { root })).toBe(false);
  });

  it("시나리오를 도는 동안 앱 코드가 바뀌면 통과 표시를 남기지 않는다", () => {
    const { root, write, commit, pushLine } = repo();
    write("src/a.ts", "export const a = 2;\n");
    const sha = commit("앱");
    const mark = startPassMark(root);
    write("src/a.ts", "export const a = 3;\n");
    expect(mark.finish({ scenarios: 1, seconds: 1, review: REVIEW })).toMatch(/남기지 않았다/);
    expect(prePushProblems(pushLine(sha), { root })[0].problem).toMatch(/통과 표시가 없/);
  });
});
