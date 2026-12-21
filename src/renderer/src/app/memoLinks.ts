const WEB_ADDRESS = /^https?:\/\/[^\s<>"]+$/iu;
const FINISHED_LINK = /\[([^[\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/gu;
const UNFINISHED_LINK_AT_END = /\[([^[\]\n]*)\]\(\s*([^()\s]*)\s*\)$/u;
const LINK_ADDRESS_BEING_TYPED = /\[[^[\]\n]*\]\([^()\s]*$/u;
const LINK_LABEL_OPENED = /\[[^[\]\n]*$/u;
const LINK_LABEL_CLOSED = /^[^[\]\n]*\]\(/u;
const SCHEME = /^[a-z][a-z\d+.-]*:/iu;
const HOST_WITH_PORT = /^(?:localhost|[a-z\d-]+(?:\.[a-z\d-]+)+):\d{1,5}(?:[/?#]|$)/iu;

export type TypedLink = { start: number; end: number; label: string; url: string };

export function webAddress(pasted: string): string | null {
  const text = pasted.trim();
  return WEB_ADDRESS.test(text) ? text : null;
}

export function withScheme(address: string): string {
  return SCHEME.test(address) && !HOST_WITH_PORT.test(address) ? address : `https://${address}`;
}

export function finishedLinkAround(text: string, from: number, to = from): TypedLink | null {
  const [left, right] = from <= to ? [from, to] : [to, from];
  for (const match of text.matchAll(FINISHED_LINK)) {
    const start = match.index;
    const end = start + match[0].length;
    const isInside = left === right ? start < left && left < end : start <= left && right <= end;
    if (isInside) return { start, end, label: match[1], url: match[2] };
  }
  return null;
}

export function endsWithUnfinishedLink(typed: string): boolean {
  const match = UNFINISHED_LINK_AT_END.exec(typed);
  return match !== null && (match[1] === "" || match[2] === "");
}

export function isInTypedLink(before: string, after: string): boolean {
  return LINK_ADDRESS_BEING_TYPED.test(before) || (LINK_LABEL_OPENED.test(before) && LINK_LABEL_CLOSED.test(after));
}
