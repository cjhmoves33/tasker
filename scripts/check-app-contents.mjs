#!/usr/bin/env node
// `pnpm dist`가 마지막에 부른다. 만든 앱(app.asar)에 실행에 필요한 것만, 빠짐없이 담겼는지 본다.
import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SELF = relative(ROOT, fileURLToPath(import.meta.url));
const APP = "release/mac-arm64/Tasker.app/Contents/Resources/app.asar";

const FOLDERS = ["out/main", "out/preload", "out/renderer", "resources", "package.json"];
// 메인 프로세스가 실행 중에 부르는 것과, 그것이 부르는 것
const LIBRARIES = [
  "@modelcontextprotocol/core",
  "@modelcontextprotocol/server",
  "@opentelemetry/api",
  "date-fns",
  "zod",
];
const MODULES = "node_modules/";
const CALLED = /\b(?:(?:require|import)\(\s*|from\s*|import\s*)(["'`])([^"'`\s]+)\1/gu;

/** @param {string} path @param {number} count */
const firstSegments = (path, count) => path.split("/").slice(0, count).join("/");
/** @param {string} path */
const libraryOf = (path) => firstSegments(path, path.startsWith("@") ? 2 : 1);

/** @param {string[]} files */
const librariesIn = (files) =>
  new Set(
    files
      .filter((file) => file.includes(MODULES))
      .map((file) => libraryOf(file.slice(file.lastIndexOf(MODULES) + MODULES.length))),
  );
/** @param {string[]} files */
const foldersIn = (files) =>
  new Set(
    files.filter((file) => !file.includes(MODULES)).map((file) => firstSegments(file, file.startsWith("out/") ? 2 : 1)),
  );

/** @param {string} code */
function calledLibraries(code) {
  const names = [...code.matchAll(CALLED)].map((match) => match[2]);
  return new Set(names.filter((name) => !name.startsWith(".") && !isBuiltin(name)).map(libraryOf));
}

/**
 * @param {string[]} files 앱에 담긴 파일. 앱 폴더에서 센 경로
 * @param {string} mainCode 담긴 out/main의 코드
 * @returns {string[]} 고칠 것. 비면 통과
 */
export function contentProblems(files, mainCode) {
  const folders = foldersIn(files);
  const libraries = librariesIn(files);
  const extraFolders = [...folders].filter((folder) => !FOLDERS.includes(folder)).sort();
  const extraLibraries = [...libraries].filter((library) => !LIBRARIES.includes(library)).sort();
  const missing = [
    ...FOLDERS.filter((folder) => !folders.has(folder)),
    ...LIBRARIES.filter((library) => !libraries.has(library)),
  ];
  const uncovered = [...calledLibraries(mainCode)]
    .filter((library) => library !== "electron" && !libraries.has(library) && !LIBRARIES.includes(library))
    .sort();

  const problems = [];
  if (extraFolders.length > 0) {
    problems.push(
      `앱에 필요 없는 폴더가 섞였습니다: ${extraFolders.join(", ")}\n` +
        "  package.json의 build.files에 실행에 필요한 폴더만 하나씩 적으세요. out/**로 적어 시나리오 결과 1GB가 설치본에 섞였던 적이 있습니다(#84).",
    );
  }
  if (extraLibraries.length > 0) {
    problems.push(
      `앱에 필요 없는 라이브러리가 섞였습니다: ${extraLibraries.join(", ")}\n` +
        `  화면용 라이브러리는 out/renderer에 이미 합쳐지니 devDependencies로 옮기세요. 메인 프로세스가 실행 중에 부르는 것이면 사용자에게 물은 뒤 ${SELF}의 LIBRARIES에 더하세요.`,
    );
  }
  if (missing.length > 0) {
    problems.push(
      `앱에 있어야 할 것이 빠졌습니다: ${missing.join(", ")}\n` +
        `  package.json의 build.files와 dependencies를 고치세요. 앱이 이제 쓰지 않는 것이면 ${SELF}의 목록에서 지우세요.`,
    );
  }
  if (uncovered.length > 0) {
    problems.push(
      `메인 프로세스가 부르는데 앱에 담기지 않은 라이브러리입니다: ${uncovered.join(", ")}\n` +
        `  이대로 설치하면 부르는 순간 앱이 멈춥니다. package.json의 dependencies로 옮기고 ${SELF}의 LIBRARIES에 더하세요.`,
    );
  }
  return problems;
}

/** asar는 [길이 정보 16바이트][파일 목록 JSON][파일 내용] 순서이고, offset은 내용이 시작하는 자리부터 센다 */
function readApp(path) {
  const asar = readFileSync(path);
  const contentStart = 8 + asar.readUInt32LE(4);
  const header = JSON.parse(asar.toString("utf8", 16, 16 + asar.readUInt32LE(12)));
  const list = (dir, at) =>
    Object.entries(dir.files).flatMap(([name, entry]) =>
      entry.files ? list(entry, `${at}${name}/`) : [{ ...entry, path: at + name }],
    );
  const files = list(header, "");
  const textOf = ({ offset, size }) => {
    const start = contentStart + Number(offset);
    return asar.toString("utf8", start, start + size);
  };
  const mainCode = files
    .filter((file) => file.path.startsWith("out/main/"))
    .map(textOf)
    .join("\n");
  return { files: files.map((file) => file.path), mainCode };
}

if (import.meta.main) {
  const { files, mainCode } = readApp(join(ROOT, APP));
  const problems = contentProblems(files, mainCode);
  for (const problem of problems) console.error(problem);
  if (problems.length === 0) console.log("앱 내용물 검사 통과: 실행에 필요한 것만 담겼다");
  process.exitCode = problems.length > 0 ? 1 : 0;
}
