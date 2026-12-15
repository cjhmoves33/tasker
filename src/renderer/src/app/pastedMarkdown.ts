const BLOCK_START = /^(?:#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>|```|~~~|---\s*$)/u;
const CLEAR_INLINE = /\*\*[^\s*][^*\n]*\*\*|`[^`\n]+`|~~[^~\n]+~~|\[[^\]\n]+\]\([^)\s]+\)/u;
const FENCE = /^\s*(?:```|~~~)/u;
const isPlainLine = (line: string) => /^[^\s|<]/u.test(line) && !BLOCK_START.test(line) && !line.includes("|");

function withoutSharedIndent(lines: string[]): string[] {
  const indents = lines.filter((line) => line.trim() !== "").map((line) => line.length - line.trimStart().length);
  const shared = Math.min(...indents);
  return lines.map((line) => line.slice(shared));
}

function separateParagraphs(lines: string[]): string[] {
  let isInFence = false;
  return lines.flatMap((line, i) => {
    const wasInFence = isInFence;
    if (FENCE.test(line)) isInFence = !isInFence;
    const followsPlainLine = i > 0 && isPlainLine(lines[i - 1]);
    return !wasInFence && followsPlainLine && isPlainLine(line) ? ["", line] : [line];
  });
}

export function pastedMarkdown(text: string): string | null {
  const body = text
    .replace(/\r\n?/gu, "\n")
    .replace(/^(?:[ \t]*\n)+/u, "")
    .trimEnd();
  const lines = withoutSharedIndent(body.split("\n"));
  const isMarkdown =
    lines.some((line) => BLOCK_START.test(line.trimStart()) || /^\|.*\|\s*$/u.test(line)) || CLEAR_INLINE.test(body);
  return isMarkdown ? separateParagraphs(lines).join("\n") : null;
}
