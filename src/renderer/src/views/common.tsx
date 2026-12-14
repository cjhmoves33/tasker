import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { ChevronDown, ChevronsUp, Equal, type LucideIcon, Repeat } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { Data, Priority, ProjectRow, Remaining } from "../../../shared/domain";
import { NO_HOLIDAY_INFO_HINT, PRIORITY_LABEL, hueOf, remainingText } from "../app/format";
import type { Dispatch, ShowRejection } from "../app/useTasker";

type Tone = "error" | "warning" | "success";

export const toneOf = (r: Remaining): Tone | null =>
  r.state === "overdue" ? "error" : r.state === "soon" ? "warning" : null;

export function StatusText({ tone, children, size = "sm" }: { tone: Tone; children: string; size?: "base" | "sm" }) {
  return (
    <HStack gap={1} align="center">
      <StatusDot variant={tone} label={children} />
      <Text size={size} color={tone} weight="medium" textWrap="nowrap">
        {children}
      </Text>
    </HStack>
  );
}

const PRIORITY_LOOK: Record<Exclude<Priority, "none">, { color: "info" | "purple" | "secondary"; icon: LucideIcon }> = {
  high: { color: "info", icon: ChevronsUp },
  medium: { color: "purple", icon: Equal },
  low: { color: "secondary", icon: ChevronDown },
};

export function PriorityLabel({ priority, isIconOnly }: { priority: Priority; isIconOnly: boolean }) {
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

export function RecurringMark({ label = "반복 할 일" }: { label?: string }) {
  return <Icon icon={Repeat} size="xsm" color="secondary" label={label} />;
}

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

export function RemainingLabel({
  remaining,
  size = "sm",
  isShort = false,
}: {
  remaining: Remaining;
  size?: "base" | "sm";
  isShort?: boolean;
}) {
  const full = remainingText(remaining);
  const text = isShort ? remaining.label : full;
  const label = <RemainingText remaining={remaining} text={text} size={size} />;
  const hint = [isShort && text !== full ? full : null, remaining.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null]
    .filter(Boolean)
    .join(" · ");
  if (!hint) return label;
  return <Tooltip content={hint}>{label}</Tooltip>;
}

export function hueVars(data: Data, areaId: string | null): CSSProperties {
  const hue = hueOf(data, areaId);
  return {
    "--tk-hue-bg": `var(--color-background-${hue})`,
    // 회색(미분류·기본함)의 테두리 토큰은 다크 모드에서 칸 배경과 같은 색이라 막대 왼쪽 띠가 사라진다. 컨트롤 테두리 토큰(칸과 3:1 이상)을 쓴다
    "--tk-hue-edge": hue === "gray" ? "var(--color-border-control)" : `var(--color-border-${hue})`,
    "--tk-hue-dot": `var(--color-icon-${hue})`,
    // 막대(--tk-hue-bg) 위 보조 글자(진행률·D-n·영업일). 보조 글자 토큰은 다크 막대 위에서 4.09~4.31:1이라 본문 기준 4.5:1에 못 미친다.
    // 그 바탕에 맞춘 글자 토큰은 라이트 7.42~13.3, 다크 5.76~8.9:1이다
    "--tk-hue-text": `var(--color-text-${hue})`,
  };
}

export const errorStatus = (message: string | null) => (message ? { type: "error" as const, message } : undefined);

/** 칸이 없는 명령(체크, 복원, 확인 창)의 거부 문구를 오류 안내로 보인다. dispatch의 두 번째 인자로 넘긴다. */
export function useRejectionToast(): ShowRejection {
  const showToast = useToast();
  return (message) => {
    if (message) showToast({ body: message, type: "error", uniqueID: "rejected" });
  };
}

type ConfirmOptions = {
  title: string;
  description: string;
  actionLabel?: string;
  /** 확인하면 부른다. 명령을 보낼 때 받은 showRejection을 dispatch에 넘기면 거부 문구가 오류 안내로 보인다. */
  onConfirm: (showRejection: ShowRejection) => void;
};

/** 삭제처럼 큰 변경을 하기 전에 한 번 묻는다. ask()로 열고, dialog를 화면에 둔다. */
export function useConfirm(): { ask: (opts: ConfirmOptions) => void; dialog: ReactNode } {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const showRejection = useRejectionToast();
  const dialog = (
    <AlertDialog
      isOpen={opts !== null}
      onOpenChange={(open) => !open && setOpts(null)}
      title={opts?.title ?? ""}
      description={opts?.description ?? ""}
      actionLabel={opts?.actionLabel ?? "삭제"}
      cancelLabel="취소"
      onAction={() => {
        opts?.onConfirm(showRejection);
        setOpts(null);
      }}
    />
  );
  return { ask: setOpts, dialog };
}

export function useProjectCompletion(dispatch: Dispatch): { toggle: (row: ProjectRow) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<{ id: string; openTasks: number } | null>(null);
  const showRejection = useRejectionToast();
  const toggle = (row: ProjectRow) => {
    const openTasks = row.progress.total - row.progress.done;
    if (row.done) dispatch({ type: "project.reopen", id: row.id }, showRejection);
    else if (openTasks > 0) setPending({ id: row.id, openTasks });
    else dispatch({ type: "project.complete", id: row.id }, showRejection);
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
        if (pending) dispatch({ type: "project.complete", id: pending.id }, showRejection);
        setPending(null);
      }}
    />
  );
  return { toggle, dialog };
}
