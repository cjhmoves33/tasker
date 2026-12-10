import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import type { ISODateString } from '@astryxdesign/core/Calendar'
import { DateInput } from '@astryxdesign/core/DateInput'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { type TableColumn, Table, pixel } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { type Data, type DayOffEntry, type ISODate, daysOffYear, yearOf } from '../../../shared/domain'
import { dayLabel } from '../app/format'
import { KOREAN_HOLIDAYS } from '../app/holidays'
import type { Dispatch } from '../app/useTasker'
import { ToneText, errorStatus } from './common'

type Props = {
  data: Data
  today: ISODate
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  dispatch: Dispatch
}

/** 줄의 구분: 공휴일 목록 그대로인지, 직접 더하거나 뺐는지 */
const MARK_LABEL: Record<NonNullable<DayOffEntry['mark']> | 'holiday', string> = {
  holiday: '공휴일',
  added: '직접 더함',
  removed: '쉬는 날에서 뺌',
}

/**
 * 설정 화면(⌘,, 앱 메뉴 "설정…"). 새 창을 만들지 않고 앱 화면 안에 띄운다(docs/spec-v2.md 모듈과 경계).
 * 지금 설정은 "쉬는 날" 하나다. 바꾼 것은 명령이라 실행 취소 한 단계이고, 남은 영업일과 캘린더에 바로 반영된다.
 */
export function SettingsDialog({ data, today, isOpen, onOpenChange, dispatch }: Props) {
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      width={720}
      maxHeight="85dvh"
      // 설정에서 바꾼 것은 이 화면에 바로 보이므로 ⌘Z가 앱 데이터를 실행 취소한다(useUndoRedo)
      data-app-undo=""
    >
      {/* 머리글과 본문을 Layout으로 나눠 둘이 같은 여백을 쓴다(제목과 본문의 왼쪽 끝이 맞는다). 본문만 스크롤된다 */}
      <Layout
        header={<DialogHeader title="설정" onOpenChange={onOpenChange} />}
        content={<LayoutContent>{isOpen && <DaysOffSettings data={data} today={today} dispatch={dispatch} />}</LayoutContent>}
      />
    </Dialog>
  )
}

/** 설정 "쉬는 날": 연도별 공휴일과 직접 더하거나 뺀 날을 보고 고친다(사용자 이야기 63~66) */
function DaysOffSettings({ data, today, dispatch }: Omit<Props, 'isOpen' | 'onOpenChange'>) {
  const [year, setYear] = useState(() => yearOf(today))
  const [date, setDate] = useState<ISODateString | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const view = useMemo(() => daysOffYear(data, year, KOREAN_HOLIDAYS), [data, year])

  const add = () => {
    if (!date) return setError('더할 날짜를 골라 주세요.')
    // 이미 쉬는 날이면 더해도 바뀌는 것이 없다. 실행 취소 단계만 생기지 않도록 알리고 만다
    const dateYear = yearOf(date)
    if (daysOffYear(data, dateYear, KOREAN_HOLIDAYS).days.some((d) => d.date === date && d.dayOff)) return setError('이미 쉬는 날입니다.')
    const failed = dispatch({ type: 'dayOff.add', date })
    setError(failed)
    if (failed) return
    // 더한 날이 보이도록 그 해로 간다
    setYear(dateYear)
    setDate(undefined)
  }

  const columns: TableColumn<DayOffEntry>[] = [
    {
      key: 'date',
      header: '날짜',
      width: pixel(140),
      renderCell: (d: DayOffEntry) => (
        // 쉬는 날은 캘린더처럼 빨갛게 보인다(calendar.css의 tk-day-off와 같은 토큰)
        <ToneText tone={d.dayOff ? 'error' : 'neutral'}>
          <Text size="sm" color="inherit" hasTabularNumbers textWrap="nowrap">
            {dayLabel(d.date)}
          </Text>
        </ToneText>
      ),
    },
    {
      key: 'holiday',
      header: '이름',
      renderCell: (d: DayOffEntry) => (
        <Text size="sm" color={d.holiday ? 'primary' : 'secondary'}>
          {d.holiday ?? (d.mark === 'added' ? '직접 더한 쉬는 날' : '공휴일 목록에 없는 날')}
        </Text>
      ),
    },
    {
      key: 'mark',
      header: '구분',
      width: pixel(130),
      renderCell: (d: DayOffEntry) => (
        <Text size="sm" color="secondary" textWrap="nowrap">
          {MARK_LABEL[d.mark ?? 'holiday']}
        </Text>
      ),
    },
    {
      key: 'action',
      header: '',
      width: pixel(150),
      align: 'end',
      // 줄마다 되풀이되는 버튼이라 글자를 보조 글자(sm, secondary)로 옅게 둔다. 표에서 날짜·이름보다 먼저 눈에 띄지 않게
      renderCell: (d: DayOffEntry) => {
        // 공휴일은 쉬는 날에서 빼고(dayOff.remove), 직접 더하거나 뺀 날은 그 표시를 지운다(dayOff.cancel). 확인창의 "취소"나 "실행 취소"와 섞이지 않게 일어날 일을 이름으로 쓴다
        const label = d.mark === 'removed' ? '다시 쉬는 날로' : '쉬는 날에서 빼기'
        const command = d.mark === null ? ({ type: 'dayOff.remove', date: d.date } as const) : ({ type: 'dayOff.cancel', date: d.date } as const)
        return (
          <Button label={label} size="sm" variant="ghost" onClick={() => dispatch(command)}>
            <Text size="sm" color="secondary" textWrap="nowrap">
              {label}
            </Text>
          </Button>
        )
      },
    },
  ]

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={3}>쉬는 날</Heading>
        <Text size="sm" color="secondary">
          회사 휴무나 연차는 더하고, 공휴일에 출근하는 날은 빼세요. 평일인 쉬는 날만 남은 영업일에서 빠집니다.
        </Text>
      </VStack>

      <HStack gap={4} align="end" justify="between">
        <HStack gap={2} align="center">
          <IconButton label="이전 해" icon={<Icon icon={ChevronLeft} />} variant="ghost" size="sm" onClick={() => setYear((y) => y - 1)} />
          <Text weight="semibold" hasTabularNumbers>
            {year}년
          </Text>
          <IconButton label="다음 해" icon={<Icon icon={ChevronRight} />} variant="ghost" size="sm" onClick={() => setYear((y) => y + 1)} />
        </HStack>
        <HStack gap={2} align="end">
          <DateInput
            label="쉬는 날로 더할 날짜"
            placeholder="날짜 고르기"
            value={date}
            onChange={(v) => {
              setDate(v ?? undefined)
              setError(null)
            }}
            status={errorStatus(error)}
          />
          <Button label="더하기" variant="primary" onClick={add} />
        </HStack>
      </HStack>

      {view.noHolidayInfo && (
        <Banner
          status="warning"
          title="공휴일 정보 없음"
          description={`앱에 ${year}년 공휴일 목록이 없습니다. 이 해의 남은 영업일은 주말과 직접 더한 쉬는 날만 뺍니다.`}
        />
      )}

      <Table
        data={view.days}
        columns={columns}
        idKey="date"
        density="compact"
        emptyState={<EmptyState title="쉬는 날이 없습니다" description="위에서 날짜를 골라 더하세요." isCompact />}
      />
    </VStack>
  )
}
