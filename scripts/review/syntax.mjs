import { parseSync } from "vite";

/** 문법이 틀려 읽지 못하면 null */
export function parse(path, text) {
  const { program, comments, errors } = parseSync(path, text);
  return errors.length > 0 ? null : { program, comments, text };
}

export function childrenOf(node) {
  return Object.values(node)
    .flat()
    .filter((value) => typeof value?.type === "string");
}

export const trimmedLines = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** 주석과 holes를 뺀 글을 줄마다 다듬는다. 들여쓰기나 주석만 달라진 것을 같은 것으로 본다 */
export function bareText({ text, comments }, { start, end }, holes = []) {
  const cuts = [...comments, ...holes]
    .filter((cut) => cut.start >= start && cut.end <= end)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let at = start;
  let kept = "";
  for (const cut of cuts) {
    if (cut.start < at) continue;
    kept += text.slice(at, cut.start);
    at = cut.end;
  }
  return trimmedLines(kept + text.slice(at, end)).join("\n");
}
