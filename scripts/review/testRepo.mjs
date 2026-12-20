import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach } from "vitest";

/** files가 main에 커밋된 저장소의 feat 브랜치. 테스트가 끝나면 지운다 */
export function tempRepos() {
  const roots = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });
  return (files) => {
    const root = mkdtempSync(join(tmpdir(), "tasker-review-test-"));
    roots.push(root);
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    const write = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    const commit = (message) => {
      git("add", "-A");
      git("commit", "-q", "--no-gpg-sign", "-m", message);
      return git("rev-parse", "HEAD");
    };
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    write(".gitignore", "out/\n");
    for (const [path, text] of Object.entries(files)) write(path, text);
    git("update-ref", "refs/remotes/origin/main", commit("처음"));
    git("switch", "-q", "-c", "feat");
    return { root, git, write, commit, rm: (path) => rmSync(join(root, path)) };
  };
}
