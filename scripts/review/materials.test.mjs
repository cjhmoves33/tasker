import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  changedFiles,
  diffText,
  issueNumbers,
  issuesOf,
  readGithubIssue,
  splitByFolder,
  takeSnapshot,
} from "./materials.mjs";
import { tempRepos } from "./testRepo.mjs";

const repo = tempRepos();

describe("리뷰할 코드", () => {
  it("커밋하지 않은 변경과 git에 더하지 않은 새 파일을 담고, 스테이징은 건드리지 않는다", () => {
    const r = repo({ "src/a.ts": "1\n" });
    r.write("src/a.ts", "2\n");
    r.write("src/new.ts", "1\n");
    r.write("out/built.js", "1\n");
    r.write("메모.md", "잠시 둔 글\n");
    const { base, tree } = takeSnapshot(r.root);
    expect(changedFiles(r.root, base, tree).map(({ path }) => path)).toEqual(["src/a.ts", "src/new.ts"]);
    expect(r.git("diff", "--cached", "--name-only")).toBe("");
  });

  it("main에 새로 들어온 변경은 빠진다", () => {
    const r = repo({ "src/a.ts": "1\n" });
    r.write("src/a.ts", "2\n");
    r.commit("일");
    r.git("switch", "-q", "main");
    r.write("src/other.ts", "1\n");
    r.git("update-ref", "refs/remotes/origin/main", r.commit("다른 일"));
    r.git("switch", "-q", "feat");
    const { base, tree } = takeSnapshot(r.root);
    expect(changedFiles(r.root, base, tree).map(({ path }) => path)).toEqual(["src/a.ts"]);
  });
});

describe("리뷰어에게 보일 바뀐 내용", () => {
  const shown = ({ root }) => {
    const { base, tree } = takeSnapshot(root);
    return diffText(root, base, tree, changedFiles(root, base, tree));
  };

  it("잠금 파일에서는 바뀐 패키지의 이름과 판만 보인다", () => {
    const lock = (version) =>
      `packages:\n\n  a@1.0.0:\n    resolution: {integrity: x}\n\n  b@${version}:\n    resolution: {integrity: ${version}}\n    engines: {node: '>=${version}'}\n`;
    const r = repo({ "pnpm-lock.yaml": lock("1.0.0") });
    r.write("pnpm-lock.yaml", lock("2.0.0"));
    expect(shown(r)).toMatch(/-\s+b@1\.0\.0:[\s\S]*\+\s+b@2\.0\.0:/);
    expect(shown(r)).not.toMatch(/engines|a@1/);
  });

  it("도구가 만든 테마 파일은 빠지고, 같은 폴더의 손으로 쓴 파일은 보인다", () => {
    const files = { "src/themes/tasker/tasker.css": "a\n", "src/themes/tasker/tasker.fonts.css": "b\n" };
    const r = repo(files);
    for (const path of Object.keys(files)) r.write(path, `바꿈 ${path}\n`);
    expect(shown(r)).toContain("+바꿈 src/themes/tasker/tasker.fonts.css");
    expect(shown(r)).not.toContain("+바꿈 src/themes/tasker/tasker.css");
  });

  it(".gitattributes로 글자가 아니라고 적은 코드도 보인다", () => {
    const r = repo({ "src/a.ts": "const a = 1;\n" });
    r.write(".gitattributes", "*.ts -diff\n");
    r.git("add", ".gitattributes");
    r.write("src/a.ts", "const a = 2;\n");
    expect(shown(r)).toContain("+const a = 2;");
  });
});

describe("큰 변경 나누기", () => {
  const file = (path, lines, generated = false) => ({ path, oldPath: path, lines, generated, binary: false });
  const paths = (groups) => groups.map((group) => group.map(({ path }) => path));

  it("300줄까지는 나누지 않고, 도구가 만든 파일의 줄은 세지 않는다", () => {
    const files = [file("src/a.ts", 300), file("pnpm-lock.yaml", 5000, true)];
    expect(splitByFolder(files)).toEqual([files]);
  });

  it("300줄을 넘으면 같은 폴더끼리 묶어 나눈다", () => {
    const files = [file("src/shared/b.ts", 100), file("src/main/a.ts", 200), file("src/shared/c.ts", 150)];
    expect(paths(splitByFolder(files))).toEqual([["src/main/a.ts"], ["src/shared/b.ts", "src/shared/c.ts"]]);
  });

  it("볼 내용이 없는 파일만으로는 묶음을 만들지 않는다", () => {
    const files = [file("src/main/a.ts", 900), file("src/themes/tasker/tasker.css", 50, true)];
    expect(paths(splitByFolder(files))).toEqual([["src/main/a.ts", "src/themes/tasker/tasker.css"]]);
  });

  it("폴더 하나가 300줄을 넘으면 그 안을 파일로 나누고, 빠지는 파일이 없다", () => {
    const files = [file("src/a.ts", 200), file("src/b.ts", 200), file("src/c.ts", 900)];
    expect(paths(splitByFolder(files))).toEqual([["src/a.ts"], ["src/b.ts"], ["src/c.ts"]]);
  });
});

describe("요구 사항을 읽을 이슈", () => {
  const read = (root, number) =>
    ({
      96: { number, title: "이슈", body: "요구 사항", url: "https://github.com/x/y/issues/96" },
      82: { number, title: "PR", body: "버그 없음", url: "https://github.com/x/y/pull/82" },
    })[number] ?? null;

  it("커밋 제목의 번호와 본문의 Closes로 찾고, 본문에 참고로 적은 번호는 보지 않는다", () => {
    const r = repo({ "src/a.ts": "1\n" });
    r.write("src/a.ts", "2\n");
    r.commit("feat: 일함 (#96)\n\n#82에서 이어짐, a&#123; 참고\n\nCloses #97");
    const { base } = takeSnapshot(r.root);
    expect(issueNumbers(r.root, base)).toEqual([96, 97]);
  });

  it("없는 번호와 PR 번호는 뺀다", () => {
    expect(issuesOf("/", [96, 82, 999], read)).toEqual([{ number: 96, title: "이슈", body: "요구 사항" }]);
  });

  it("없는 번호와 읽지 못한 것을 가려, 읽지 못했으면 이유를 알리며 멈춘다", () => {
    const { root } = repo({ "src/a.ts": "1\n" });
    const ghSaying = (message) => {
      const command = join(root, "gh");
      writeFileSync(command, `#!/bin/sh\necho '${message}' >&2\nexit 1\n`);
      chmodSync(command, 0o755);
      return command;
    };
    const missing = ghSaying("GraphQL: Could not resolve to an issue or pull request with the number of 999.");
    expect(readGithubIssue(root, 999, missing)).toBeNull();
    expect(() => readGithubIssue(root, 96, ghSaying("error connecting to api.github.com"))).toThrow(/error connecting/);
  });
});
