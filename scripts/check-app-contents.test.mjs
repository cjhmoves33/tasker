import { describe, expect, it } from "vitest";
import { contentProblems } from "./check-app-contents.mjs";

const NEEDED = [
  "out/main/index.js",
  "out/main/chunks/launch-CI4KDG6G.js",
  "out/preload/index.js",
  "out/renderer/index.html",
  "resources/trayTemplate.png",
  "package.json",
  "node_modules/@modelcontextprotocol/core/package.json",
  "node_modules/@modelcontextprotocol/server/dist/index.js",
  "node_modules/@opentelemetry/api/package.json",
  "node_modules/date-fns/package.json",
  "node_modules/zod/index.js",
];
const REQUIRED = NEEDED.filter((file) => file.startsWith("out/") || file.startsWith("resources/"));
const MAIN_CODE = `
  const node_path = require("node:path");
  const electron = require("electron");
  const launch = require("./chunks/launch-CI4KDG6G.js");
  const stdio = require("@modelcontextprotocol/server/stdio");
  const zod = require("zod");
`;

const problemsOf = ({ files = NEEDED, mainCode = MAIN_CODE, hasOurIcon = true }) =>
  contentProblems({ files, required: REQUIRED, mainCode, hasOurIcon });

describe("설치할 앱의 내용물 검사", () => {
  it("실행에 필요한 폴더와 라이브러리만 담은 앱은 통과한다", () => {
    expect(problemsOf({})).toEqual([]);
  });

  it("빌드 폴더에 남은 시나리오 결과와 PR 사진이 섞이면 어느 폴더인지 한 번씩 알린다", () => {
    const files = [
      ...NEEDED,
      "out/verify/passed.json",
      "out/verify/panels/resize/data/chromium/Cache/data_0",
      "out/pr-shots/before/a.png",
    ];
    const problems = problemsOf({ files });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("out/verify, out/pr-shots\n");
  });

  it("화면 코드에 이미 합쳐진 라이브러리나 다른 라이브러리 안에 든 라이브러리가 섞이면 이름을 알린다", () => {
    const files = [
      ...NEEDED,
      "node_modules/react/index.js",
      "node_modules/@lexical/react/package.json",
      "node_modules/zod/node_modules/left-pad/index.js",
    ];
    const problems = problemsOf({ files });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("react, @lexical/react, left-pad\n");
  });

  it("폴더와 라이브러리가 함께 섞이면 고칠 곳이 다르니 따로 알린다", () => {
    const problems = problemsOf({ files: [...NEEDED, "node_modules/react/index.js", "out/verify/passed.json"] });
    expect(problems).toEqual([
      expect.stringMatching(/out\/verify\n.*build\.files/u),
      expect.stringMatching(/react\n.*devDependencies/u),
    ]);
  });

  it("빌드한 파일이나 라이브러리가 하나라도 빠지면 이름을 알린다", () => {
    const left = ["out/main/chunks/launch-CI4KDG6G.js", "node_modules/@opentelemetry/api/package.json"];
    const problems = problemsOf({ files: NEEDED.filter((file) => !left.includes(file)) });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("out/main/chunks/launch-CI4KDG6G.js, @opentelemetry/api\n");
  });

  it("메인이 부르는 라이브러리가 담기지 않았으면 알리고, Node와 Electron에 든 것과 메인의 다른 파일은 묻지 않는다", () => {
    const mainCode = `${MAIN_CODE} require("fs"); import("@scope/late/sub"); const { x } = require('new-library/x');`;
    const problems = problemsOf({ mainCode });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("@scope/late, new-library");
  });

  it("electron-builder가 아이콘을 찾지 못해 조용히 기본 아이콘을 넣으면 알린다", () => {
    const problems = problemsOf({ hasOurIcon: false });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("build/icon.icns");
  });
});
