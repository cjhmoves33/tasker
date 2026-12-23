import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const ELECTRON_IN_DIST = "Electron.app/Contents/MacOS/Electron";

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasker-sandbox-"));
  // 막지 못했을 때 진짜 Electron이 샌드박스 안에서 켜지지 않게, 켜졌다는 표시만 남기는 가짜를 준다
  for (const name of [ELECTRON_IN_DIST, "electron"]) {
    const fake = join(dir, "dist", name);
    mkdirSync(dirname(fake), { recursive: true });
    writeFileSync(fake, `#!/bin/sh\ntouch "${join(dir, "launched")}"\n`);
    chmodSync(fake, 0o755);
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const runInSandbox = (script, ...args) =>
  spawnSync(process.execPath, [join(HERE, script), ...args], {
    encoding: "utf8",
    env: { ...process.env, SANDBOX_RUNTIME: "1", ELECTRON_OVERRIDE_DIST_PATH: join(dir, "dist") },
  });

describe("샌드박스 안에서 부른 확인 도구", () => {
  it.each([
    ["driver.mjs", () => [join(dir, "evidence")]],
    ["run-all.mjs", () => ["checklist/row-shape"]],
  ])("%s는 앱을 켜지 않고 까닭과 할 일을 알리며 실패로 끝난다", (script, args) => {
    const { status, stderr } = runInSandbox(script, ...args());

    expect(existsSync(join(dir, "launched"))).toBe(false);
    expect(status).toBe(1);
    expect(stderr).toContain("샌드박스 안이라 앱을 켜지 않았습니다");
    expect(stderr).toContain("단독으로 다시 실행하세요");
  });

  it("앱을 켜지 않는 사용법과 시나리오 목록은 그대로 보인다", () => {
    expect(runInSandbox("driver.mjs").stderr).toContain("사용: node");
    expect(runInSandbox("run-all.mjs", "--list")).toMatchObject({ status: 0 });
  });
});
