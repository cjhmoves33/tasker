import { CommandPalette } from '@astryxdesign/core/CommandPalette'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useMemo } from 'react'
import { type Data, type DetailRef, type ISODate, search } from '../../../shared/domain'
import { remainingText, shortDate } from '../app/format'

type Item = { id: string; label: string; auxiliaryData: { ref: DetailRef; meta: string; done: boolean } }

type Props = {
  data: Data
  today: ISODate
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  onPick: (ref: DetailRef) => void
}

export function SearchPalette({ data, today, isOpen, onOpenChange, onPick }: Props) {
  const source = useMemo(
    () => ({
      search: (query: string): Item[] =>
        search(data, query, today).map((r) => ({
          id: `${r.kind}:${r.id}`,
          label: r.title,
          auxiliaryData: {
            ref: { kind: r.kind, id: r.id },
            done: r.done,
            meta:
              r.kind === 'project'
                ? `업무 · ${r.area?.name ?? '미분류'} · ${r.done ? '완료' : remainingText(r.remaining)}`
                : `할 일 · ${r.project?.name ?? '기본함'}${r.scheduled ? ` · ${shortDate(r.scheduled)}` : ''}${r.done ? ' · 완료' : ''}`,
          },
        })),
      bootstrap: (): Item[] => [],
    }),
    [data, today],
  )

  return (
    <CommandPalette
      label="검색"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      searchSource={source}
      emptySearchText="찾는 항목이 없습니다"
      emptyBootstrapText="업무와 할 일의 제목·메모에서 찾습니다"
      onValueChange={(value) => {
        const [kind, id] = value.split(':') as ['project' | 'task', string]
        onPick({ kind, id })
        onOpenChange(false)
      }}
      renderItem={(item: Item) => (
        <VStack gap={0}>
          <HStack gap={2}>
            <Text hasStrikethrough={item.auxiliaryData.done}>{item.label}</Text>
          </HStack>
          <Text size="xsm" color="secondary">
            {item.auxiliaryData.meta}
          </Text>
        </VStack>
      )}
    />
  )
}
