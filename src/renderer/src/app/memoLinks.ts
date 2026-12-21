const WEB_ADDRESS = /^https?:\/\/[^\s<>"]+$/iu;
const FINISHED_LINK = /\[([^[\]\n]+)\]\(([^()\s]+)\)/gu;
const UNFINISHED_LINK_AT_END = /\[([^[\]\n]*)\]\(\s*([^()\s]*)\s*\)$/u;

export type TypedLink = { start: number; end: number; label: string; url: string };

export function webAddress(pasted: string): string | null {
  const text = pasted.trim();
  return WEB_ADDRESS.test(text) ? text : null;
}

export function finishedLinkAround(text: string, caret: number): TypedLink | null {
  for (const match of text.matchAll(FINISHED_LINK)) {
    const start = match.index;
    const end = start + match[0].length;
    if (start < caret && caret < end) return { start, end, label: match[1], url: match[2] };
  }
  return null;
}

export function endsWithUnfinishedLink(typed: string): boolean {
  const match = UNFINISHED_LINK_AT_END.exec(typed);
  return match !== null && (match[1] === "" || match[2] === "");
}
