import { describe, expect, it } from "vitest";
import { newState, writeState } from "../../scripts/review/state.mjs";
import { tempRepos } from "../../scripts/review/testRepo.mjs";
import { startPassMark } from "../../scripts/verify-gate.mjs";
import { reasonToContinue } from "./verify-before-stop.mjs";

const repo = tempRepos();

function changedRepo() {
  const r = repo({ "src/a.ts": "export const a = 1;\n", "AGENTS.md": "안내\n" });
  r.write("src/a.ts", "export const a = 2;\n");
  return r;
}

describe("통과 표시 없이 끝내려 할 때", () => {
  it("앱 코드를 바꿨으면 한 번 되돌려 보내고, 두 번째에는 끝내게 한다", () => {
    const { root } = changedRepo();
    expect(reasonToContinue({ stop_hook_active: false }, root)).toMatch(/src\/a\.ts.*pnpm verify/);
    expect(reasonToContinue({ stop_hook_active: true }, root)).toBeNull();
  });

  it("지금 코드로 통과했거나 앱 코드를 바꾸지 않았으면 끝내게 하고, 통과한 뒤 또 바꿨으면 되돌려 보낸다", () => {
    const { root, write } = changedRepo();
    const review = { issues: [], numbers: [], reviews: [], rebutted: [], minor: [], unclear: [], models: [] };
    startPassMark(root).finish({ scenarios: 1, seconds: 1, review });
    expect(reasonToContinue({}, root)).toBeNull();
    write("src/a.ts", "export const a = 3;\n");
    expect(reasonToContinue({}, root)).not.toBeNull();
    const docs = repo({ "AGENTS.md": "안내\n" });
    docs.write("AGENTS.md", "고친 안내\n");
    expect(reasonToContinue({}, docs.root)).toBeNull();
  });

  it.each([
    ["pnpm verify", "running", true],
    ["pnpm verify --jobs=4", "running", true],
    ["pnpm verify 2>&1", "running", true],
    ["pnpm verify", "completed", false],
    ["pnpm verify timeline", "running", false],
    ["sleep 99 # pnpm verify", "running", false],
  ])("뒤에서 %s(%s)가 있을 때 끝내게 하는가: %s", (command, status, isAllowed) => {
    const { root } = changedRepo();
    const reason = reasonToContinue({ background_tasks: [{ type: "shell", status, command }] }, root);
    expect(reason === null).toBe(isAllowed);
  });

  it("프로토타입 브랜치에서는 끝내게 한다", () => {
    const r = changedRepo();
    r.git("switch", "-q", "-c", "proto/x");
    expect(reasonToContinue({}, r.root)).toBeNull();
  });

  it("리뷰를 세 번 돌고 지적이 남아 사용자에게 넘기는 브랜치에서만 끝내게 한다", () => {
    const { root, git } = changedRepo();
    writeState(root, { ...newState("feat"), rounds: 3, findings: [{ id: 1, status: "open" }] });
    expect(reasonToContinue({}, root)).toBeNull();
    git("switch", "-q", "-c", "other");
    expect(reasonToContinue({}, root)).not.toBeNull();
  });
});
