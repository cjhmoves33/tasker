import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../..");
const SKILL = ".claude/skills/verify-tasker";
const VERIFY = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts.verify;
const FEATURE = `export default {
  title: "기능",
  code: ["src/a.ts"],
  scenarios: [{ name: "one", title: "하나", steps: ["shot:a"] }],
};
`;

const APP = "export const a = 1;\n";
const RESTORES_APP = `import { writeFileSync } from "node:fs"; writeFileSync("src/a.ts", ${JSON.stringify(APP)});`;

const folders = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** 진짜 run-all과 통과 표시를 쓰고, 빌드(pnpm build)는 셸 명령 build를, 드라이버는 코드 driver를 돌리는 저장소 */
function repository(build, driver = "") {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "run-all-")));
  folders.push(folder);
  const root = join(folder, "work");
  const write = (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  for (const file of [`${SKILL}/run-all.mjs`, `${SKILL}/sandbox.mjs`, "scripts/pass-mark.mjs"])
    cpSync(join(ROOT, file), join(root, file));
  write(join(root, SKILL, "driver.mjs"), driver);
  write(join(root, SKILL, "features/feature.mjs"), FEATURE);
  write(join(root, "src/a.ts"), APP);
  write(join(root, ".gitignore"), "out/\n");
  write(join(folder, "bin/pnpm"), `#!/bin/sh\n${build}\n`);
  chmodSync(join(folder, "bin/pnpm"), 0o755);
  execFileSync("git", ["init", "-q"], { cwd: root });

  const env = { ...process.env, PATH: `${join(folder, "bin")}${delimiter}${process.env.PATH}`, SANDBOX_RUNTIME: "" };
  return {
    verify: () => spawnSync("sh", ["-c", VERIFY], { cwd: root, encoding: "utf8", env }),
    marked: () => existsSync(join(root, "out/verify/passed.json")),
  };
}

describe("pnpm verify로 시나리오 전체를 통과하면", () => {
  it("그 앱 코드를 통과 표시로 남긴다", () => {
    const { verify, marked } = repository("exit 0");
    expect(verify()).toMatchObject({ status: 0, stdout: expect.stringContaining("1개 통과, 0개 실패") });
    expect(marked()).toBe(true);
  });

  it.each([
    ["바뀌었을 때는", ""],
    ["바뀌었다가 시나리오가 도는 동안 되돌아왔을 때도", RESTORES_APP],
  ])("빌드하는 동안 앱 코드가 %s 통과 표시를 남기지 않는다", (_, driver) => {
    const { verify, marked } = repository("echo 'export const a = 2;' > src/a.ts", driver);
    expect(verify()).toMatchObject({ status: 0, stdout: expect.stringContaining("1개 통과, 0개 실패") });
    expect(marked()).toBe(false);
  });

  it("빌드가 실패했을 때는 시나리오를 돌리지 않고 실패로 끝난다", () => {
    const { verify, marked } = repository("exit 3");
    const { status, stdout } = verify();
    expect(status).not.toBe(0);
    expect(stdout).not.toContain("통과");
    expect(marked()).toBe(false);
  });
});
