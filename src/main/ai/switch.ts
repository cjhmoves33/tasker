import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord } from "../../shared/isRecord";

const switchFile = (dir: string) => join(dir, "ai-connection.json");

export function isAiOn(dir: string): boolean {
  try {
    const saved: unknown = JSON.parse(readFileSync(switchFile(dir), "utf8"));
    return isRecord(saved) && saved.on === true;
  } catch {
    return false;
  }
}

export function saveAiOn(dir: string, on: boolean): void {
  mkdirSync(dir, { recursive: true });
  const file = switchFile(dir);
  writeFileSync(`${file}.tmp`, JSON.stringify({ on }));
  renameSync(`${file}.tmp`, file);
}
