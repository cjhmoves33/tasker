import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { List, ListItem } from '@astryxdesign/core/List'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { CalendarRange, CheckCircle2, Flame, Folder, Inbox, Plus, Sun, Tag, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useContainerReveal } from '@astryxdesign/core/hooks'
import { type Data, type ISODate, type ProjectNav, type Scope, type Sidebar as SidebarNav, sidebar } from '../../../shared/domain'
import { scopeTitle } from '../app/format'
import { KOREAN_HOLIDAYS } from '../app/holidays'
import type { Dispatch } from '../app/useTasker'
import { RemainingLabel, errorStatus, useConfirm } from './common'

type Props = {
  data: Data
  today: ISODate
  scope: Scope
  onScope: (scope: Scope) => void
  dispatch: Dispatch
}

const same = (a: Scope, b: Scope) => JSON.stringify(a) === JSON.stringify(b)

function Count({ n }: { n: number }) {
  return n > 0 ? (
    <Text size="sm" color="secondary" hasTabularNumbers>
      {n}
    </Text>
  ) : null
}

export function Sidebar({ data, today, scope, onScope, dispatch }: Props) {
  const nav = useMemo(() => sidebar(data, today, KOREAN_HOLIDAYS), [data, today])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const item = (target: Scope, icon: React.ComponentType, count?: number) => (
    <ListItem
      key={JSON.stringify(target)}
      label={scopeTitle(target, data)}
      startContent={<Icon icon={icon} size="sm" color="secondary" />}
      endContent={count !== undefined ? <Count n={count} /> : undefined}
      isSelected={same(scope, target)}
      onClick={() => onScope(target)}
    />
  )

  const projectItems = (projects: ProjectNav[]) =>
    projects.map((p) => (
      <ListItem
        key={p.id}
        label={<Text maxLines={1}>{p.name}</Text>}
        startContent={<Icon icon={Folder} size="xsm" color="tertiary" />}
        // 사이드바는 폭이 좁아 업무 이름이 먼저 보이도록 남은 기간을 한 단계 작게(sm) 쓴다
        endContent={<RemainingLabel remaining={p.remaining} size="sm" />}
        isSelected={same(scope, { kind: 'project', projectId: p.id })}
        onClick={() => onScope({ kind: 'project', projectId: p.id })}
      />
    ))

  const submitArea = () => {
    const message = dispatch({ type: 'area.create', name })
    if (message) return setError(message)
    setName('')
    setError(null)
    setAdding(false)
  }

  return (
    <VStack gap={4}>
      <List density="compact">
        {item({ kind: 'today' }, Sun, nav.counts.today)}
        {item({ kind: 'next7' }, CalendarRange, nav.counts.next7)}
        {item({ kind: 'deadlines' }, Flame, nav.counts.deadlines)}
        {item({ kind: 'inbox' }, Inbox, nav.counts.inbox)}
      </List>

      <VStack gap={1}>
        <HStack justify="between" align="center" paddingInline={2}>
          <Text type="label" color="secondary">
            리스트
          </Text>
          <IconButton label="리스트 추가" icon={<Icon icon={Plus} size="sm" />} variant="ghost" size="sm" onClick={() => setAdding(!adding)} />
        </HStack>
        {adding && (
          <VStack gap={1} paddingInline={2}>
            <TextInput
              label="새 리스트 이름"
              isLabelHidden
              size="sm"
              placeholder="새 리스트 이름 (예: 샵바이)"
              value={name}
              onChange={setName}
              onEnter={submitArea}
              status={errorStatus(error)}
              hasAutoFocus
            />
          </VStack>
        )}
        <List density="compact">
          {nav.areas.map((a) => [
            <ListItem
              key={a.id}
              label={<Text weight="semibold">{a.name}</Text>}
              endContent={<Count n={a.projects.length} />}
              isSelected={same(scope, { kind: 'area', areaId: a.id })}
              onClick={() => onScope({ kind: 'area', areaId: a.id })}
            />,
            ...projectItems(a.projects),
          ])}
          <ListItem
            key="unclassified"
            label={<Text weight="semibold">{scopeTitle({ kind: 'unclassified' }, data)}</Text>}
            endContent={<Count n={nav.unclassified.length} />}
            isSelected={same(scope, { kind: 'unclassified' })}
            onClick={() => onScope({ kind: 'unclassified' })}
          />
          {projectItems(nav.unclassified)}
        </List>
      </VStack>

      <TagSection tags={nav.tags} scope={scope} onScope={onScope} dispatch={dispatch} />

      {/* 맨 아래: 완료 목록 다음에 휴지통 (spec-v2 "범위와 사이드바") */}
      <List density="compact">
        {item({ kind: 'completed' }, CheckCircle2)}
        {item({ kind: 'trash' }, Trash2)}
      </List>
    </VStack>
  )
}

type TagNav = SidebarNav['tags'][number]

/**
 * 태그 구역(미분류 다음, 완료 목록 앞). 태그는 할 일 상세에서 붙일 때 생기므로 태그가 없으면 구역을 그리지 않는다.
 * 줄의 메뉴에서 이름을 바꾸거나 지운다. 지운 태그 범위를 보고 있었으면 App의 resolveScope가 오늘로 돌린다.
 */
function TagSection({ tags, scope, onScope, dispatch }: { tags: TagNav[]; scope: Scope; onScope: (scope: Scope) => void; dispatch: Dispatch }) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const confirm = useConfirm()
  const showToast = useToast()
  // 저장이나 취소로 닫은 뒤 입력칸이 사라지며 오는 blur는 무시한다
  const closed = useRef(false)
  if (tags.length === 0) return null

  const startRename = (tag: TagNav) => {
    closed.current = false
    setRenaming(tag.id)
    setName(tag.name)
    setError(null)
  }
  /** 이름을 바꾸지 않고 닫는다. 태그는 원래 이름 그대로다 */
  const close = () => {
    closed.current = true
    setRenaming(null)
    setError(null)
  }
  /**
   * Enter나 포커스를 잃을 때 저장한다. Enter가 거부되면 입력칸을 남겨 오류를 보여 준다.
   * 포커스를 잃을 때 거부되면 원래 이름으로 닫고, 입력칸에 이미 보인 오류가 아니면 안내로 한 번 보여 준다(입력을 조용히 버리지 않는다).
   * Esc는 저장하지 않고 닫는다.
   */
  const submitRename = (tag: TagNav, by: 'enter' | 'blur') => {
    if (closed.current) return
    const message = name === tag.name ? null : dispatch({ type: 'tag.rename', id: tag.id, name })
    if (!message) return close()
    if (by === 'enter') return setError(message)
    if (message !== error) showToast({ body: message, type: 'error', uniqueID: 'tag-rename' })
    close()
  }

  return (
    <VStack gap={1}>
      <HStack paddingInline={2}>
        <Text type="label" color="secondary">
          태그
        </Text>
      </HStack>
      <List density="compact">
        {tags.map((tag) =>
          renaming === tag.id ? (
            <VStack key={tag.id} gap={1} paddingInline={2}>
              <TextInput
                label="태그 이름"
                isLabelHidden
                size="sm"
                value={name}
                onChange={setName}
                onEnter={() => submitRename(tag, 'enter')}
                onBlur={() => submitRename(tag, 'blur')}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  close()
                }}
                status={errorStatus(error)}
                hasAutoFocus
              />
            </VStack>
          ) : (
            <TagRow
              key={tag.id}
              tag={tag}
              isSelected={same(scope, { kind: 'tag', tagId: tag.id })}
              onSelect={() => onScope({ kind: 'tag', tagId: tag.id })}
              onRename={() => startRename(tag)}
              onDelete={() =>
                confirm.ask({
                  title: `'${tag.name}' 태그를 삭제할까요?`,
                  description: '태그만 삭제되고, 이 태그가 붙어 있던 할 일은 그대로 남습니다. ⌘Z로 실행 취소할 수 있습니다.',
                  onConfirm: () => dispatch({ type: 'tag.delete', id: tag.id }),
                })
              }
            />
          ),
        )}
      </List>
      {confirm.dialog}
    </VStack>
  )
}

type TagRowProps = { tag: TagNav; isSelected: boolean; onSelect: () => void; onRename: () => void; onDelete: () => void }

/**
 * 태그 줄. 메뉴("…") 버튼은 줄에 마우스를 올리거나 줄·버튼에 포커스가 있을 때만 보이고(Tab으로도 닿는다), 메뉴가 열린 동안은 계속 보인다.
 * 쉬는 동안의 줄은 범위·리스트 줄과 모양이 같다(아이콘·이름·끝의 개수). 보이지 않는 버튼은 자리를 차지하지 않아 개수가 같은 세로줄에 선다.
 * 버튼이 보이는 동안은 개수를 감춘다(isRevealInverted). 개수는 자리를 지켜 버튼이 나타날 때 줄의 다른 것이 흔들리지 않는다.
 * 버튼(28px)이 줄을 높이지 않게(다른 줄과 같은 28px) 버튼 칸을 글자 한 줄 높이(spacing-5)로 두고 버튼을 줄의 위아래 여백에 겹쳐 둔다
 */
function TagRow({ tag, isSelected, onSelect, onRename, onDelete }: TagRowProps) {
  const reveal = useContainerReveal()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuReveal = reveal.getContentRevealProps()
  const countConceal = reveal.getContentRevealProps({ isRevealInverted: true })
  return (
    <ListItem
      {...reveal.getContainerProps({ hoverDelay: 150, forceState: menuOpen ? 'active' : undefined })}
      label={<Text maxLines={1}>{tag.name}</Text>}
      startContent={<Icon icon={Tag} size="sm" color="secondary" />}
      endContent={
        <HStack gap={1} align="center">
          <HStack {...countConceal}>
            <Count n={tag.count} />
          </HStack>
          <HStack {...menuReveal} height="var(--spacing-5)" align="center">
            <MoreMenu
              label={`'${tag.name}' 태그 메뉴`}
              size="sm"
              alignment="end"
              onOpenChange={setMenuOpen}
              items={[
                { label: '이름 바꾸기', onClick: onRename },
                { label: '삭제', variant: 'destructive', onClick: onDelete },
              ]}
            />
          </HStack>
        </HStack>
      }
      isSelected={isSelected}
      onClick={onSelect}
    />
  )
}
