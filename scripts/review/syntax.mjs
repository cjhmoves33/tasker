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

const trimmedLines = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const isInside = (inner, outer) => inner.start >= outer.start && inner.end <= outer.end;

/** 여러 줄 글자값의 들여쓰기와 빈 줄은 뜻이 있어, 다듬은 줄과 따로 원래 글을 남긴다 */
function multilineTexts(node, holes) {
  if (holes.some((hole) => isInside(node, hole))) return [];
  if (node.type === "TemplateElement") return node.value.raw.includes("\n") ? [JSON.stringify(node.value.raw)] : [];
  return childrenOf(node).flatMap((child) => multilineTexts(child, holes));
}

/** 주석과 holes를 뺀 글의 줄들. 들여쓰기나 주석만 달라진 것을 같은 것으로 본다 */
export function bareLines({ text, comments }, node, holes = []) {
  const cuts = [...comments, ...holes]
    .filter((cut) => isInside(cut, node))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let at = node.start;
  let kept = "";
  for (const cut of cuts) {
    if (cut.start < at) continue;
    kept += text.slice(at, cut.start);
    at = cut.end;
  }
  return [...trimmedLines(kept + text.slice(at, node.end)), ...multilineTexts(node, holes)];
}

/** others에 있는 것을 하나씩 짝지어 빼고 남은 것 */
export function without(items, others) {
  const left = [...others];
  return items.filter((item) => {
    const at = left.indexOf(item);
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
}
