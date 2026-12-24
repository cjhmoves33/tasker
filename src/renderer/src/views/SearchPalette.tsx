import { CommandPalette, CommandPaletteInput } from "@astryxdesign/core/CommandPalette";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useMemo } from "react";
import { type Data, type DetailRef, type ISODate, type Row, type Tag, search } from "../../../shared/domain";
import { INBOX_LABEL, areaName, hasDate, periodText, remainingText } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import { TagChips } from "./TagChips";

type Item = { id: string; label: string; auxiliaryData: { meta: string; tags: Tag[]; done: boolean } };

function metaOf(r: Row): string {
  const parts =
    r.kind === "task"
      ? ["할 일", r.project?.name ?? INBOX_LABEL, hasDate(r) && periodText(r)]
      : [
          r.kind === "area" ? "리스트" : `업무 · ${areaName(r.area)}`,
          !r.done && (r.remaining ? remainingText(r.remaining) : "마감 없음"),
        ];
  return [...parts, r.done && "완료"].filter(Boolean).join(" · ");
}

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
            meta: metaOf(r),
            tags: r.kind === "task" ? r.tags : [],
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
      input={<CommandPaletteInput placeholder="리스트·업무·할 일 찾기" label="리스트·업무·할 일 찾기" />}
      emptySearchText="맞는 리스트, 업무, 할 일이 없습니다. 휴지통은 찾지 않습니다"
      emptyBootstrapText="리스트와 업무 이름, 할 일 제목, 메모, 태그 이름을 입력하여 찾을 수 있습니다"
      onValueChange={(value) => {
        const [kind, id] = value.split(":");
        if (kind === "area" || kind === "project" || kind === "task") onPick({ kind, id });
        onOpenChange(false);
      }}
      renderItem={(item: Item) => (
        <StackItem size="fill">
          <VStack gap={1}>
            <VStack gap={0}>
              <Text hasStrikethrough={item.auxiliaryData.done}>{item.label}</Text>
              <Text size="sm" color="secondary">
                {item.auxiliaryData.meta}
              </Text>
            </VStack>
            {item.auxiliaryData.tags.length > 0 && <TagChips tags={item.auxiliaryData.tags} />}
          </VStack>
        </StackItem>
      )}
    />
  );
}
