#!/usr/bin/env node
import { existsSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SELF = relative(ROOT, fileURLToPath(import.meta.url));
const APP_RESOURCES = "release/mac-arm64/Tasker.app/Contents/Resources";
const APP = `${APP_RESOURCES}/app.asar`;
const ICON = "build/icon.icns";

const FOLDERS = ["out/main", "out/preload", "out/renderer", "resources"];
const CALLED_BY_MAIN = ["@modelcontextprotocol/server", "date-fns", "zod"];
const CALLED_BY_LIBRARIES = ["@modelcontextprotocol/core", "@opentelemetry/api"];
const LIBRARIES = [...CALLED_BY_MAIN, ...CALLED_BY_LIBRARIES];
const MODULES = "node_modules/";
const IMPORTS = /\b(?:(?:require|import)\(\s*|from\s*|import\s*)(["'`])([^"'`\s]+)\1/gu;
const SHOWN = 10;

const firstSegments = (path, count) => path.split("/").slice(0, count).join("/");
const placeOf = (file) => firstSegments(file, file.startsWith("out/") ? 2 : 1);
const libraryOf = (path) => firstSegments(path, path.startsWith("@") ? 2 : 1);
const libraryHolding = (file) => libraryOf(file.slice(file.lastIndexOf(MODULES) + MODULES.length));
const listed = (names) =>
  names.slice(0, SHOWN).join(", ") + (names.length > SHOWN ? ` 외 ${names.length - SHOWN}개` : "");

export function contentProblems({ files, required, mainCode, hasOurIcon }) {
  const packed = new Set(files);
  const places = new Set(files.filter((file) => !file.includes(MODULES)).map(placeOf));
  const libraries = new Set(files.filter((file) => file.includes(MODULES)).map(libraryHolding));
  const called = new Set(
    Array.from(mainCode.matchAll(IMPORTS), (match) => match[2])
      .filter((name) => !name.startsWith(".") && !isBuiltin(name))
      .map(libraryOf),
  );

  const extraPlaces = [...places].filter((place) => place !== "package.json" && !FOLDERS.includes(place));
  const extraLibraries = [...libraries].filter((library) => !LIBRARIES.includes(library));
  const missing = [
    ...required.filter((file) => !packed.has(file)),
    ...LIBRARIES.filter((library) => !libraries.has(library)),
  ];
  const uncovered = [...called].filter(
    (library) => library !== "electron" && !libraries.has(library) && !LIBRARIES.includes(library),
  );

  const problems = [];
  if (extraPlaces.length > 0) {
    problems.push(
      `앱에 필요 없는 파일이 섞였습니다: ${listed(extraPlaces)}\n` +
        "  package.json의 build.files에 실행에 필요한 폴더만 하나씩 적으세요. out/**로 적어 시나리오 결과 1GB가 설치본에 섞였던 적이 있습니다(#84).",
    );
  }
  if (extraLibraries.length > 0) {
    problems.push(
      `앱에 필요 없는 라이브러리가 섞였습니다: ${listed(extraLibraries)}\n` +
        `  화면용 라이브러리는 out/renderer에 이미 합쳐지니 devDependencies로 옮기세요. 메인 프로세스가 실행 중에 부르는 것이면 사용자에게 물은 뒤 ${SELF}의 목록에 더하세요.`,
    );
  }
  if (missing.length > 0) {
    problems.push(
      `앱에 있어야 할 것이 빠졌습니다: ${listed(missing)}\n` +
        `  package.json의 build.files와 dependencies를 고치세요. 메인 프로세스가 이제 부르지 않는 라이브러리면 ${SELF}의 목록에서 지우세요.`,
    );
  }
  if (uncovered.length > 0) {
    problems.push(
      `메인 프로세스가 부르는데 앱에 담기지 않은 라이브러리입니다: ${listed(uncovered)}\n` +
        `  이대로 설치하면 부르는 순간 앱이 멈춥니다. package.json의 dependencies로 옮기고, 사용자에게 물은 뒤 ${SELF}의 목록에 더하세요.`,
    );
  }
  if (!hasOurIcon) {
    problems.push(
      `앱 아이콘이 ${ICON}와 다릅니다.\n` +
        "  electron-builder는 아이콘을 찾지 못해도 멈추지 않고 Electron 기본 아이콘을 씁니다(#101). 파일이 없으면 node scripts/app-icon.mjs로 다시 만들고, 있으면 package.json의 build가 다른 자리를 보게 바뀌었는지 보세요.",
    );
  }
  return problems;
}

/** asar는 [길이 정보 16바이트][파일 목록 JSON][파일 내용] 순서다. 2GB가 넘을 수 있어 목록까지만 읽는다 */
function packedFiles(path) {
  const app = openSync(path, "r");
  const read = (start, size) => {
    const part = Buffer.alloc(size);
    readSync(app, part, 0, size, start);
    return part;
  };
  const header = JSON.parse(read(16, read(0, 16).readUInt32LE(12)).toString());
  const list = (dir, at) =>
    Object.entries(dir.files).flatMap(([name, entry]) => (entry.files ? list(entry, `${at}${name}/`) : [at + name]));
  return list(header, "");
}

const filesIn = (folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)));

function hasOurIcon() {
  const [ours, packed] = [ICON, `${APP_RESOURCES}/icon.icns`].map((file) => join(ROOT, file));
  return existsSync(ours) && existsSync(packed) && readFileSync(ours).equals(readFileSync(packed));
}

if (import.meta.main) {
  const problems = contentProblems({
    files: packedFiles(join(ROOT, APP)),
    required: FOLDERS.flatMap(filesIn),
    mainCode: filesIn("out/main")
      .map((file) => readFileSync(join(ROOT, file), "utf8"))
      .join("\n"),
    hasOurIcon: hasOurIcon(),
  });
  for (const problem of problems) console.error(problem);
  if (problems.length === 0) console.log("앱 내용물 검사 통과: 실행에 필요한 것만 빠짐없이 담겼다");
  process.exitCode = problems.length > 0 ? 1 : 0;
}
