import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  type LucideIcon,
  Minus,
  SquareCheck,
  TextQuote,
  Type,
} from "lucide-react";

export type SlashBlock = { label: string; markdown: string; icon: LucideIcon };

const SLASH_BLOCKS: readonly SlashBlock[] = [
  { label: "본문", markdown: "", icon: Type },
  { label: "제목 1", markdown: "# ", icon: Heading1 },
  { label: "제목 2", markdown: "## ", icon: Heading2 },
  { label: "제목 3", markdown: "### ", icon: Heading3 },
  { label: "점 목록", markdown: "- ", icon: List },
  { label: "번호 목록", markdown: "1. ", icon: ListOrdered },
  { label: "체크 항목", markdown: "- [ ] ", icon: SquareCheck },
  { label: "인용", markdown: "> ", icon: TextQuote },
  { label: "구분선", markdown: "---", icon: Minus },
];

const FINAL_CONSONANT = /[ᆨ-ᇂ]/gu;
const FINAL_CONSONANT_KEYS =
  "ㄱ ㄲ ㄱㅅ ㄴ ㄴㅈ ㄴㅎ ㄷ ㄹ ㄹㄱ ㄹㅁ ㄹㅂ ㄹㅅ ㄹㅌ ㄹㅍ ㄹㅎ ㅁ ㅂ ㅂㅅ ㅅ ㅆ ㅇ ㅈ ㅊ ㅋ ㅌ ㅍ ㅎ".split(" ");

const keysTyped = (text: string) =>
  text
    .normalize("NFKD")
    .replace(FINAL_CONSONANT, (final) => FINAL_CONSONANT_KEYS[final.charCodeAt(0) - 0x11a8].normalize("NFKD"));

function wordStarts(label: string): string[] {
  const words = label.split(" ");
  return words.map((_, i) => words.slice(i).join(""));
}

export function slashBlocksFor(query: string): SlashBlock[] {
  const typed = keysTyped(query.replaceAll(" ", ""));
  return SLASH_BLOCKS.filter(({ label }) => wordStarts(label).some((start) => keysTyped(start).startsWith(typed)));
}
