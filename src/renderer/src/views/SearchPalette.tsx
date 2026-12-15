import { CommandPalette, CommandPaletteInput } from "@astryxdesign/core/CommandPalette";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useMemo } from "react";
import { type Data, type DetailRef, type ISODate, search } from "../../../shared/domain";
import { INBOX_LABEL, areaName, remainingText, shortDate, tagsText } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";

type Item = { id: string; label: string; auxiliaryData: { meta: string; done: boolean } };

type Props = {
  data: Data;
  today: ISODate;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (ref: DetailRef) => void;
};

export function SearchPalette({ data, today, isOpen, onOpenChange, onPick }: Props) {
  const source = useMemo(
    () => ({
      search: (query: string): Item[] =>
        search(data, query, today, KOREAN_HOLIDAYS).map((r) => ({
          id: `${r.kind}:${r.id}`,
          label: r.title,
          auxiliaryData: {
            done: r.done,
            meta:
              r.kind === "project"
                ? `업무 · ${areaName(r.area)} · ${r.done ? "완료" : remainingText(r.remaining)}`
                : `할 일 · ${r.project?.name ?? INBOX_LABEL}${r.scheduled ? ` · ${shortDate(r.scheduled)}` : ""}${r.tags.length ? ` · ${tagsText(r.tags)}` : ""}${r.done ? " · 완료" : ""}`,
          },
        })),
      bootstrap: (): Item[] => [],
    }),
    [data, today],
  );

  return (
    <CommandPalette
      label="검색"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      searchSource={source}
      input={<CommandPaletteInput placeholder="업무·할 일 찾기" label="업무·할 일 찾기" />}
      emptySearchText="맞는 업무나 할 일이 없습니다. 휴지통은 찾지 않습니다"
      emptyBootstrapText="업무 이름, 할 일 제목, 메모, 태그 이름을 입력하여 찾을 수 있습니다"
      onValueChange={(value) => {
        const [kind, id] = value.split(":");
        if (kind === "project" || kind === "task") onPick({ kind, id });
        onOpenChange(false);
      }}
      renderItem={(item: Item) => (
        <VStack gap={0}>
          <Text hasStrikethrough={item.auxiliaryData.done}>{item.label}</Text>
          <Text size="sm" color="secondary">
            {item.auxiliaryData.meta}
          </Text>
        </VStack>
      )}
    />
  );
}
