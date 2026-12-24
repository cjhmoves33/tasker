import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OXLINT = join(ROOT, "node_modules/.bin/oxlint");

let roots = [];

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

function problems(file, code) {
  const root = mkdtempSync(join(tmpdir(), "tasker-decisions-"));
  roots.push(root);
  mkdirSync(join(root, "scripts/lint"), { recursive: true });
  copyFileSync(join(ROOT, "scripts/lint/tasker.mjs"), join(root, "scripts/lint/tasker.mjs"));
  const config = readFileSync(join(ROOT, ".oxlintrc.json"), "utf8").replace('"typeAware": true', '"typeAware": false');
  writeFileSync(join(root, ".oxlintrc.json"), config);
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), code);
  const result = spawnSync(OXLINT, ["--disable-nested-config", "--format", "json", file], {
    cwd: root,
    encoding: "utf8",
  });
  return JSON.parse(result.stdout).diagnostics.map((d) => `${d.message} ${d.help ?? ""}`);
}

describe("하지 않기로 정한 것을 넣으면 lint가 이유를 알리며 막는다", () => {
  it.each([
    [
      "메인의 알림",
      "src/main/a.ts",
      'import { Notification } from "electron";\nnew Notification().show();\n',
      "알림은 넣지 않는다",
    ],
    ["화면의 알림", "src/renderer/src/a.ts", 'new Notification("회의");\n', "알림은 넣지 않는다"],
    [
      "Dock 아이콘 배지",
      "src/main/a.ts",
      'import { app } from "electron";\napp.setBadgeCount(3);\n',
      "Dock 아이콘 배지는",
    ],
    [
      "화면의 인터넷 요청",
      "src/renderer/src/a.ts",
      'void fetch("https://example.com");\n',
      "인터넷에서 데이터를 받지 않는다",
    ],
    ["메인의 인터넷 요청", "src/main/a.ts", 'void fetch("https://example.com");\n', "인터넷에서 데이터를 받지 않는다"],
    [
      "Electron의 인터넷 요청",
      "src/main/a.ts",
      'import { net } from "electron";\nnet.request("https://example.com");\n',
      "인터넷에서 데이터를 받지 않는다",
    ],
    [
      "Node의 인터넷 요청",
      "src/main/a.ts",
      'import { get } from "node:https";\nget("https://example.com");\n',
      "인터넷에서 데이터를 받지 않는다",
    ],
    [
      "두 번째 창",
      "src/main/a.ts",
      'import { BrowserWindow } from "electron";\nexport const openSettings = () => new BrowserWindow();\n',
      "하나만 둔다",
    ],
    [
      "FullCalendar의 유료 타임라인",
      "src/renderer/src/a.ts",
      'import timeline from "@fullcalendar/react-scheduler/timeline";\nexport default timeline;\n',
      "FullCalendar의 타임라인은 쓰지 않는다",
    ],
    [
      "빠른 추가의 날짜 라이브러리",
      "src/shared/domain/a.ts",
      'import { parse } from "ko-chrono";\nexport default parse;\n',
      "빠른 추가 문장은 직접 만든 규칙",
    ],
  ])("%s", (_, file, code, reason) => {
    expect(problems(file, code)).toEqual([expect.stringContaining(reason)]);
  });

  it("하나뿐인 창을 만드는 createWindow와 무료 FullCalendar는 막지 않는다", () => {
    expect(
      problems(
        "src/main/a.ts",
        'import { BrowserWindow } from "electron";\nexport function createWindow() {\n  return new BrowserWindow();\n}\n',
      ),
    ).toEqual([]);
    expect(
      problems(
        "src/renderer/src/a.ts",
        'import dayGrid from "@fullcalendar/react/daygrid";\nexport default dayGrid;\n',
      ),
    ).toEqual([]);
  });
});
