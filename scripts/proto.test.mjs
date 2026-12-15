import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { done, issueProblems, start } from "./proto.mjs";

const FULL_ISSUE = `proto/time-block에서 써 봤다.

## 스크린샷
![끝을 끄는 안](https://example.com/a.png)

## 정한 것
- 30분 단위로 늘인다

## 가짜로 한 것
- [x] 저장: 형식 버전을 올린다
- [x] 반복 할 일: 길이를 다음 할 일로 넘긴다
`;

let folders = [];
afterEach(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  folders = [];
});

const git = (root, ...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const branches = (root) => git(root, "branch", "--format=%(refname:short)").split("\n");

function write(root, file, content) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), content);
}

function commit(root, file, content) {
  write(root, file, content);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", file);
}

/** 원격의 main이 로컬보다 한 커밋 앞선 저장소 */
function repo() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "proto-")));
  folders.push(folder);
  const [remote, other, root] = ["remote.git", "other", "work"].map((name) => join(folder, name));
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["clone", "-q", remote, other], { stdio: "ignore" });
  for (const [key, value] of Object.entries({ "user.name": "t", "user.email": "t@example.com" }))
    git(other, "config", key, value);
  git(other, "switch", "-q", "-C", "main");
  commit(other, "GLOSSARY.md", "용어\n");
  git(other, "push", "-q", "origin", "main");
  execFileSync("git", ["clone", "-q", remote, root]);
  for (const [key, value] of Object.entries({ "user.name": "t", "user.email": "t@example.com" }))
    git(root, "config", key, value);
  commit(other, "src/new.ts", "새 코드\n");
  git(other, "push", "-q", "origin", "main");
  return root;
}

const startIn = (root, ...args) => start(args, { root, install: () => {} });
const doneIn = (root, body, issue = "54") => done([issue], { root, readIssue: () => body });

/** 프로토타입을 만들어 쓰고 다른 브랜치로 옮긴 저장소 */
function prototyped({ changed = "src/view.ts" } = {}) {
  const root = repo();
  startIn(root, "time-block", "끝을 끌어 늘이는 게 편한가?");
  commit(root, changed, "흉내\n");
  git(root, "switch", "-q", "main");
  return root;
}

vi.spyOn(console, "log").mockImplementation(() => {});

describe("프로토타입 시작", () => {
  it("원격의 최신 main에서 브랜치를 만들고 궁금한 것을 첫 커밋에 남긴다", () => {
    const root = repo();
    expect(startIn(root, "time-block", "끝을 끌어 늘이는 게 편한가?")).toEqual([]);
    expect(git(root, "branch", "--show-current")).toBe("proto/time-block");
    expect(git(root, "log", "-1", "--format=%s")).toBe("궁금한 것: 끝을 끌어 늘이는 게 편한가?");
    expect(git(root, "ls-files")).toContain("src/new.ts");
  });

  it("궁금한 것이 없거나 비어 있으면 브랜치를 만들지 않는다", () => {
    const root = repo();
    expect(startIn(root, "time-block")[0]).toMatch(/궁금한 것을 적으세요/);
    expect(startIn(root, "time-block", "  ")[0]).toMatch(/궁금한 것을 적으세요/);
    expect(branches(root)).toEqual(["main"]);
  });

  it("커밋하지 않은 변경이 있으면 시작하지 않는다", () => {
    const root = repo();
    write(root, "GLOSSARY.md", "고치던 것\n");
    expect(startIn(root, "time-block", "편한가?")[0]).toMatch(/커밋하지 않은 변경/);
    expect(branches(root)).toEqual(["main"]);
  });

  it("브랜치 이름이 될 수 없는 이름과 이미 있는 이름은 받지 않는다", () => {
    const root = prototyped();
    expect(startIn(root, "시간 블록", "편한가?")[0]).toMatch(/이름은 영어 소문자/);
    expect(startIn(root, "time-block", "편한가?")[0]).toMatch(/이미 있습니다/);
  });
});

describe("이슈에 남길 것", () => {
  it("세 항목이 있고 가짜로 한 것마다 답을 정했으면 통과한다", () => {
    expect(issueProblems(FULL_ISSUE)).toEqual([]);
    expect(issueProblems(FULL_ISSUE.replaceAll("\n", "\r\n"))).toEqual([]);
  });

  it("없거나 비어 있는 항목을 모두 알린다", () => {
    expect(issueProblems("## 정한 것\n\n## 가짜로 한 것\n- [x] 저장: 형식 버전을 올린다")).toEqual([
      '이슈에 "## 스크린샷"이 없거나 비어 있습니다.',
      '이슈에 "## 정한 것"이 없거나 비어 있습니다.',
    ]);
  });

  it("스크린샷 항목에 글만 있으면 막는다", () => {
    const body = FULL_ISSUE.replace(/!\[.*\n/, "나중에 올림\n");
    expect(issueProblems(body)).toEqual(['"## 스크린샷"에 그림이 없습니다.']);
  });

  it("가짜로 한 것에 답을 정하지 않은 것이 있으면 그것을 알린다", () => {
    const body = FULL_ISSUE.replace("- [x] 반복", "- [ ] 반복");
    expect(issueProblems(body)).toEqual(["답을 정하지 않았습니다: 반복 할 일: 길이를 다음 할 일로 넘긴다"]);
  });

  it("체크만 하고 답을 적지 않은 것도 알린다", () => {
    const body = FULL_ISSUE.replace("저장: 형식 버전을 올린다", "저장:");
    expect(issueProblems(body)).toEqual(["답을 정하지 않았습니다: 저장:"]);
  });

  it("가짜로 한 것이 체크리스트가 아니면 막는다", () => {
    expect(issueProblems(FULL_ISSUE.replaceAll("- [x] ", "- "))[0]).toMatch(/체크리스트/);
  });
});

describe("프로토타입 끝내기", () => {
  it("이슈에 남길 것이 다 있으면 브랜치를 지운다", () => {
    const root = prototyped();
    expect(doneIn(root, FULL_ISSUE)).toEqual([]);
    expect(branches(root)).toEqual(["main"]);
  });

  it("이슈에 빠진 것이 있으면 브랜치를 남긴다", () => {
    const root = prototyped();
    expect(doneIn(root, FULL_ISSUE.replace("## 정한 것", "## 기타"))).toHaveLength(1);
    expect(branches(root)).toContain("proto/time-block");
  });

  it("본문에 브랜치 이름이 없는 이슈로는 지우지 않는다", () => {
    const root = prototyped();
    expect(doneIn(root, FULL_ISSUE.replace("proto/time-block", "시간 블록"))[0]).toMatch(/브랜치 이름을 하나만/);
    expect(doneIn(root, FULL_ISSUE.replace("proto/time-block", "proto/time-block-2"))[0]).toMatch(/하나만/);
    expect(branches(root)).toContain("proto/time-block");
  });

  it("아직 그 브랜치에 있으면 지우지 않는다", () => {
    const root = prototyped();
    git(root, "switch", "-q", "proto/time-block");
    expect(doneIn(root, FULL_ISSUE)[0]).toMatch(/아직 쓰고 있습니다/);
    expect(branches(root)).toContain("proto/time-block");
  });

  it("커밋하지 않은 흉내 코드가 다른 브랜치로 따라왔으면 지우지 않는다", () => {
    const root = prototyped();
    write(root, "src/leftover.ts", "흉내\n");
    expect(doneIn(root, FULL_ISSUE)[0]).toMatch(/커밋하지 않은 변경/);
    expect(branches(root)).toContain("proto/time-block");
  });

  it("그 브랜치에 적은 용어집이나 ADR이 있으면 지우지 않는다", () => {
    for (const changed of ["GLOSSARY.md", "docs/adr/0017-time-block.md"]) {
      const root = prototyped({ changed });
      expect(doneIn(root, FULL_ISSUE), changed).toEqual([expect.stringContaining(changed)]);
      expect(branches(root)).toContain("proto/time-block");
    }
  });

  it("이슈 번호가 아니면 이슈를 읽지 않는다", () => {
    const readIssue = vi.fn();
    expect(done(["time-block"], { root: "/", readIssue })[0]).toMatch(/이슈 번호를 적으세요/);
    expect(readIssue).not.toHaveBeenCalled();
  });
});
