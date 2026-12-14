import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "check-terms.mjs");
const GLOSSARY = [
  "# 앱",
  "",
  "**바구니**:",
  "물건을 담는 그릇.",
  "_Avoid_: 자루",
  "_검사_: `자루에 담`, `헌 자루`",
  "",
].join("\n");

let roots = [];

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

/** @param {Record<string, string | Uint8Array>} files 저장소 루트에서 센 경로와 내용. 용어 문서를 주면 기본 것 대신 쓴다 */
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "check-terms-"));
  roots.push(root);
  mkdirSync(join(root, "scripts"));
  copyFileSync(SCRIPT, join(root, "scripts/check-terms.mjs"));
  for (const [file, content] of Object.entries({ "GLOSSARY.md": GLOSSARY, ...files })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  execFileSync("git", ["init", "-q"], { cwd: root });
  return root;
}

function check(root) {
  const result = spawnSync(process.execPath, [join(root, "scripts/check-terms.mjs")], { cwd: root, encoding: "utf8" });
  return { status: result.status, output: result.stderr };
}

describe("용어집과 다른 말 검사", () => {
  it("_검사_ 구절이 든 줄을 파일·줄 번호와 정한 용어로 알리고 실패한다", () => {
    const { status, output } = check(repo({ "docs/a.md": "첫 줄\n물건을 자루에 담는다\n" }));

    expect(status).toBe(1);
    expect(output).toContain('docs/a.md:2: "자루에 담" — 용어집 "바구니"(GLOSSARY.md:3)');
    expect(output).toContain("용어집과 다른 말 1곳");
    expect(output).toContain("- 바구니(GLOSSARY.md:3): 물건을 담는 그릇.");
  });

  it("구절이 없으면 아무것도 찍지 않고 통과한다", () => {
    expect(check(repo({ "src/a.ts": 'const label = "바구니에 담는다";\n' }))).toEqual({ status: 0, output: "" });
  });

  it("용어 문서는 _Avoid_·_검사_ 줄만 빼고 본다", () => {
    const glossary = `${GLOSSARY}\n**선반**:\n헌 자루를 올려 두는 곳.\n`;

    const { status, output } = check(repo({ "GLOSSARY.md": glossary }));

    expect(status).toBe(1);
    expect(output).toContain('GLOSSARY.md:9: "헌 자루"');
    expect(output).toContain("용어집과 다른 말 1곳");
  });

  it("기록(.scratch, ADR, 조사, 끝난 버전 v1~v3의 명세와 기능 테스트 보고서), git이 무시하는 파일, 이진 파일은 보지 않는다", () => {
    const misuse = "물건을 자루에 담는다\n";

    const root = repo({
      ".scratch/v1/review.md": misuse,
      "docs/adr/0001-a.md": misuse,
      "docs/research/a.md": misuse,
      "docs/spec-v1.md": misuse,
      "docs/spec-v3.md": misuse,
      "docs/walkthrough.html": misuse,
      "docs/walkthrough-v2.html": misuse,
      ".gitignore": "out/\n",
      "out/a.js": misuse,
      "resources/a.png": Buffer.concat([Buffer.from([0]), Buffer.from(misuse)]),
    });

    expect(check(root)).toEqual({ status: 0, output: "" });
  });

  it("새 버전의 명세와 기능 테스트 보고서는 검사한다", () => {
    const misuse = "물건을 자루에 담는다\n";

    const { status, output } = check(repo({ "docs/spec-v4.md": misuse, "docs/walkthrough-v3.html": misuse }));

    expect(status).toBe(1);
    expect(output).toContain('docs/spec-v4.md:1: "자루에 담"');
    expect(output).toContain('docs/walkthrough-v3.html:1: "자루에 담"');
    expect(output).toContain("용어집과 다른 말 2곳");
  });

  it("심볼릭 링크는 따라가지 않고 건너뛴다(디렉터리를 가리키는 node_modules 링크)", () => {
    const outside = mkdtempSync(join(tmpdir(), "check-terms-outside-"));
    roots.push(outside);
    writeFileSync(join(outside, "a.md"), "물건을 자루에 담는다\n");
    const root = repo({ ".gitignore": "node_modules/\n" });
    symlinkSync(outside, join(root, "node_modules"));

    expect(check(root)).toEqual({ status: 0, output: "" });
  });

  it("_검사_ 줄이 하나도 없으면 검사하지 않은 채 통과하지 않고, 되살리라고 하며 실패한다", () => {
    const glossary = GLOSSARY.replace(/^_검사_:.*$/mu, "");

    const { status, output } = check(repo({ "GLOSSARY.md": glossary }));

    expect(status).toBe(1);
    expect(output).toContain("_검사_ 줄을 하나도 찾지 못했다");
    expect(output).toContain("되살린다");
  });

  it("구절을 백틱으로 적지 않은 _검사_ 줄은 그 줄을 알리며 실패한다", () => {
    const glossary = GLOSSARY.replace("_검사_: `자루에 담`, `헌 자루`", "_검사_: 자루에 담");

    const { status, output } = check(repo({ "GLOSSARY.md": glossary }));

    expect(status).toBe(1);
    expect(output).toContain("GLOSSARY.md:6: _검사_ 줄은");
  });
});
