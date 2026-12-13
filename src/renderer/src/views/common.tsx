import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { ChevronDown, ChevronsUp, Equal, Repeat } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { Data, Priority, ProjectRow, Remaining } from "../../../shared/domain";
import { NO_HOLIDAY_INFO_HINT, PRIORITY_LABEL, hueOf, remainingText } from "../app/format";
import type { Dispatch } from "../app/useTasker";

type Tone = "error" | "warning" | "success" | "neutral";

const TONE_COLOR: Record<Tone, string> = {
  error: "var(--color-text-error)",
  warning: "var(--color-text-warning)",
  success: "var(--color-text-success)",
  neutral: "var(--color-text-secondary)",
};

/** 남은 기간의 색: 마감 초과는 빨강, D-3 이내는 노랑, 그 밖은 색 없음 */
export const toneOf = (r: Remaining): Tone | null =>
  r.state === "overdue" ? "error" : r.state === "soon" ? "warning" : null;

/**
 * 안에 둔 글자를 상태 색으로 칠한다. Text의 color에는 상태 색(오류·경고·성공)이 없어서,
 * 색을 정한 HStack으로 감싸고 안의 Text는 color="inherit"로 물려받는다.
 */
export function ToneText({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    // oxlint-disable-next-line react/forbid-component-props -- Text의 color에 상태 색이 없어 토큰(TONE_COLOR)으로 칠한다
    <HStack gap={1} align="center" style={{ color: TONE_COLOR[tone] }}>
      {children}
    </HStack>
  );
}

/** 상태 하나를 점과 글자로 보여준다. Badge는 개수 전용이라 상태 표시에 쓰지 않는다(AGENTS.md). */
export function StatusText({ tone, children, size = "sm" }: { tone: Tone; children: string; size?: "base" | "sm" }) {
  return (
    <ToneText tone={tone}>
      <StatusDot variant={tone} label={children} />
      <Text size={size} color="inherit" weight="medium" textWrap="nowrap">
        {children}
      </Text>
    </ToneText>
  );
}

/**
 * 우선순위의 색과 모양 (spec-v2 사용자 이야기 22, 2026-12-10 UI 점검 C1).
 * 빨강·노랑은 시간 경고(밀림·마감 초과·D-3 이내)에만 쓰므로 우선순위 아이콘은 파랑·보라·회색으로 칠하고,
 * 색만으로 구분하지 않도록 아이콘 모양(높음 ⇈, 보통 =, 낮음 ⌄)으로도 높낮이를 보인다. 글자는 보조 글자색으로 둬 줄 끝의 경고보다 조용하게 둔다
 */
const PRIORITY_LOOK: Record<
  Exclude<Priority, "none">,
  { color: "info" | "purple" | "secondary"; icon: typeof Equal }
> = {
  high: { color: "info", icon: ChevronsUp },
  medium: { color: "purple", icon: Equal },
  low: { color: "secondary", icon: ChevronDown },
};

/**
 * 할 일 줄의 우선순위 (spec-v2 "화면에 보이는 것"). 줄 끝에 작게 붙는다. 없음이면 아무것도 그리지 않는다.
 * isIconOnly: 가운데 칸이 좁을 때 제목에 자리를 내주려고 아이콘만 둔다(이름은 툴팁과 화면 낭독기로)
 */
export function PriorityLabel({ priority, isIconOnly = false }: { priority: Priority; isIconOnly?: boolean }) {
  if (priority === "none") return null;
  const look = PRIORITY_LOOK[priority];
  if (isIconOnly) {
    const name = `우선순위 ${PRIORITY_LABEL[priority]}`;
    return (
      <Tooltip content={name}>
        <Icon icon={look.icon} size="sm" color={look.color} label={name} />
      </Tooltip>
    );
  }
  return (
    <HStack gap={1} align="center">
      <Icon icon={look.icon} size="sm" color={look.color} />
      <Text size="sm" color="secondary" textWrap="nowrap">
        {PRIORITY_LABEL[priority]}
      </Text>
    </HStack>
  );
}

/** 반복 표시 (spec-v2 "화면에 보이는 것"): 반복 할 일의 줄과 캘린더의 앞으로의 반복 일정 */
export function RecurringMark({ label = "반복 할 일" }: { label?: string }) {
  return <Icon icon={Repeat} size="xsm" color="secondary" label={label} />;
}

/**
 * 남은 기간 글자: D-3 이내 노랑, 마감 초과 빨강(점과 함께), 그 밖은 보조 글자색. 툴팁은 없다.
 * 툴팁을 겹쳐 둘 수 없는 자리(타임라인의 업무 이름 칸 단추 안)는 이것을 바로 쓴다
 */
export function RemainingText({
  remaining,
  text = remaining.label,
  size = "sm",
}: {
  remaining: Remaining;
  text?: string;
  size?: "base" | "sm";
}) {
  const tone = toneOf(remaining);
  return tone ? (
    <StatusText tone={tone} size={size}>
      {text}
    </StatusText>
  ) : (
    <Text size={size} color="secondary" hasTabularNumbers textWrap="nowrap">
      {text}
    </Text>
  );
}

/**
 * 남은 기간 (명세 2장). 공휴일 정보가 없어 "영업일 최대 n"이면 그 이유를 툴팁으로 알린다.
 * 체크리스트의 핵심 정보라 줄에서는 본문 크기(base)로 쓴다. 폭이 좁은 사이드바·상세 패널은 sm.
 * isShort: 가운데 칸이 좁을 때 D-n만 쓰고 영업일은 툴팁으로 돌린다(제목이 먼저 자리를 갖게)
 */
export function RemainingLabel({
  remaining,
  size = "sm",
  isShort = false,
}: {
  remaining: Remaining;
  size?: "base" | "sm";
  isShort?: boolean;
}) {
  const text = isShort ? remaining.label : remainingText(remaining);
  const label = <RemainingText remaining={remaining} text={text} size={size} />;
  const hint = [
    isShort && text !== remainingText(remaining) ? remainingText(remaining) : null,
    remaining.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null,
  ]
    .filter(Boolean)
    .join(" · ");
  if (!hint) return label;
  return <Tooltip content={hint}>{label}</Tooltip>;
}

/**
 * 리스트 색을 CSS 변수(--tk-hue-bg·--tk-hue-edge·--tk-hue-dot·--tk-hue-text)로 넘긴다. 캘린더(calendar.css)와 타임라인(timeline.css)의 막대·점이 쓴다.
 * areaId가 리스트가 아니면(미분류·기본함) 회색이다
 */
export function hueVars(data: Data, areaId: string | null): CSSProperties {
  const hue = hueOf(data, areaId);
  return {
    "--tk-hue-bg": `var(--color-background-${hue})`,
    // 회색(미분류·기본함)의 테두리 토큰은 다크 모드에서 칸 배경과 같은 색이라 막대 왼쪽 띠가 사라진다. 컨트롤 테두리 토큰(칸과 3:1 이상)을 쓴다
    "--tk-hue-edge": hue === "gray" ? "var(--color-border-control)" : `var(--color-border-${hue})`,
    "--tk-hue-dot": `var(--color-icon-${hue})`,
    // 막대(--tk-hue-bg) 위 보조 글자(진행률·D-n·영업일). 보조 글자 토큰은 다크 막대 위에서 4.09~4.31:1이라 본문 기준 4.5:1에 못 미친다.
    // 그 바탕에 맞춘 글자 토큰은 라이트 7.42~13.3, 다크 5.76~8.9:1이다(2026-12-11 v3 UI 점검 A1)
    "--tk-hue-text": `var(--color-text-${hue})`,
  } as CSSProperties;
}

/** 입력칸의 오류 표시(Astryx status). 오류가 없으면 undefined. */
export const errorStatus = (message: string | null) => (message ? { type: "error" as const, message } : undefined);

/** 삭제처럼 큰 변경을 하기 전에 한 번 묻는다. ask()로 열고, dialog를 화면에 둔다. */
export function useConfirm(): {
  ask: (opts: { title: string; description: string; actionLabel?: string; onConfirm: () => void }) => void;
  dialog: ReactNode;
} {
  const [opts, setOpts] = useState<{
    title: string;
    description: string;
    actionLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const dialog = (
    <AlertDialog
      isOpen={opts !== null}
      onOpenChange={(open) => !open && setOpts(null)}
      title={opts?.title ?? ""}
      description={opts?.description ?? ""}
      actionLabel={opts?.actionLabel ?? "삭제"}
      cancelLabel="취소"
      onAction={() => {
        opts?.onConfirm();
        setOpts(null);
      }}
    />
  );
  return { ask: setOpts, dialog };
}

/**
 * 업무 완료 (명세 4.3): 남은 할 일이 있으면 "남은 할 일 n개도 완료 처리할까요?"를 묻고,
 * 확인하면 업무와 남은 할 일을 함께 완료한다. 취소하면 아무것도 바꾸지 않는다.
 * 완료된 업무를 다시 누르면 되돌린다.
 */
export function useProjectCompletion(dispatch: Dispatch): { toggle: (row: ProjectRow) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<{ id: string; openTasks: number } | null>(null);
  const toggle = (row: ProjectRow) => {
    const openTasks = row.progress.total - row.progress.done;
    if (row.done) dispatch({ type: "project.reopen", id: row.id });
    else if (openTasks > 0) setPending({ id: row.id, openTasks });
    else dispatch({ type: "project.complete", id: row.id });
  };
  const dialog = (
    <AlertDialog
      isOpen={pending !== null}
      onOpenChange={(open) => !open && setPending(null)}
      title={`남은 할 일 ${pending?.openTasks ?? 0}개도 완료 처리할까요?`}
      description="업무와 남은 할 일을 함께 완료합니다."
      actionLabel="완료 처리"
      actionVariant="primary"
      cancelLabel="취소"
      onAction={() => {
        if (pending) dispatch({ type: "project.complete", id: pending.id });
        setPending(null);
      }}
    />
  );
  return { toggle, dialog };
}
