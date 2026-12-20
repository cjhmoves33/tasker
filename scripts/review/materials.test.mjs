import { describe, expect, it } from "vitest";
import { changedFiles, issuesOf, splitByFolder, takeSnapshot } from "./materials.mjs";
import { tempRepos } from "./testRepo.mjs";

const repo = tempRepos();

describe("리뷰할 코드", () => {
  it("커밋하지 않은 변경과 git에 더하지 않은 새 파일을 담고, 스테이징은 건드리지 않는다", () => {
    const r = repo({ "src/a.ts": "1\n" });
    r.write("src/a.ts", "2\n");
    r.write("src/new.ts", "1\n");
    r.write("out/built.js", "1\n");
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

describe("큰 변경 나누기", () => {
  const file = (path, lines, generated = false) => ({ path, oldPath: path, lines, generated, binary: false });
  const paths = (groups) => groups.map((group) => group.map(({ path }) => path));

  it("300줄까지는 나누지 않고, 도구가 만든 파일의 줄은 세지 않는다", () => {
    const files = [file("src/a.ts", 300), file("pnpm-lock.yaml", 5000, true)];
    expect(splitByFolder(files)).toEqual([files]);
  });

  it("300줄을 넘으면 같은 폴더끼리 묶어 나눈다", () => {
    const files = [file("src/main/a.ts", 100), file("src/shared/b.ts", 150), file("src/main/c.ts", 100)];
    expect(paths(splitByFolder(files))).toEqual([["src/main/a.ts", "src/main/c.ts"], ["src/shared/b.ts"]]);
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

  it("커밋의 번호로 찾고, 없는 번호와 PR 번호는 뺀다", () => {
    const r = repo({ "src/a.ts": "1\n" });
    r.write("src/a.ts", "2\n");
    r.commit("feat: 일함 (#96)\n\n#82에서 이어짐. #999, a&#123; 참고");
    const { base } = takeSnapshot(r.root);
    expect(issuesOf(r.root, base, read)).toEqual([{ number: 96, title: "이슈", body: "요구 사항" }]);
  });
});
