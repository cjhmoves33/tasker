import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon, type IconColor } from "@astryxdesign/core/Icon";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { ChevronDown, ChevronsUp, Equal, Flag, type LucideIcon, Repeat } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { AreaRow, Command, Data, Priority, ProjectRow, Remaining } from "../../../shared/domain";
import { NO_HOLIDAY_INFO_HINT, PRIORITY_LABEL, hueOf, remainingText } from "../app/format";
import type { Dispatch, ShowRejection } from "../app/useTasker";

type Tone = "error" | "warning" | "success";

export const toneOf = (r: Remaining | null): Tone | null =>
  r?.state === "overdue" ? "error" : r?.state === "soon" ? "warning" : null;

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

type ColorNotUsedForWarnings = Exclude<IconColor, Tone>;

export const PRIORITY_LOOK: Record<Priority, { color: ColorNotUsedForWarnings; icon: LucideIcon }> = {
  high: { color: "info", icon: ChevronsUp },
  medium: { color: "purple", icon: Equal },
  low: { color: "secondary", icon: ChevronDown },
  none: { color: "disabled", icon: Flag },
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

export function RecurringMark({ label = "반복 할 일", color = "secondary" }: { label?: string; color?: IconColor }) {
  return <Icon icon={Repeat} size="xsm" color={color} label={label} />;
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
  // 회색 테두리 토큰은 다크 모드에서 칸 배경과 같은 색이라 왼쪽 띠가 사라진다.
  const edge = hue === "gray" ? "var(--color-border-control)" : `var(--color-border-${hue})`;
  const vividAt3To1 = `color-mix(in oklab, var(--color-icon-${hue}), ${edge})`;
  return {
    "--tk-hue-bg": `var(--color-background-${hue})`,
    "--tk-hue-edge": edge,
    "--tk-hue-dot": `var(--color-icon-${hue})`,
    "--tk-hue-mark": vividAt3To1,
    "--tk-hue-text": `var(--color-text-${hue})`,
  };
}

export const errorStatus = (message: string | null) => (message ? { type: "error" as const, message } : undefined);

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
  onConfirm: (showRejection: ShowRejection) => void;
};

export type AskConfirm = (opts: ConfirmOptions) => void;

export function useConfirm(): { ask: AskConfirm; dialog: ReactNode } {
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

type Pending = { complete: Command; title: string; description: string };

function askBeforeCompleting(row: ProjectRow | AreaRow): Pending | null {
  const openTasks = row.progress.total - row.progress.done;
  if (row.kind === "project")
    return openTasks === 0
      ? null
      : {
          complete: { type: "project.complete", id: row.id },
          title: `남은 할 일 ${openTasks}개도 완료 처리할까요?`,
          description: "업무와 남은 할 일을 함께 완료합니다.",
        };
  const left = [row.projects.open > 0 && `업무 ${row.projects.open}개`, openTasks > 0 && `할 일 ${openTasks}개`];
  const inside = left.filter(Boolean).join("와 ");
  return inside === ""
    ? null
    : {
        complete: { type: "area.complete", id: row.id },
        title: `남은 ${inside}도 완료 처리할까요?`,
        description: "리스트 안에 남은 것을 함께 완료합니다.",
      };
}

export function useCompletion(dispatch: Dispatch): {
  toggle: (row: ProjectRow | AreaRow) => void;
  dialog: ReactNode;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const showRejection = useRejectionToast();
  const toggle = (row: ProjectRow | AreaRow) => {
    const { kind, id } = row;
    if (row.done) return dispatch({ type: `${kind}.reopen`, id }, showRejection);
    const ask = askBeforeCompleting(row);
    if (ask) setPending(ask);
    else dispatch({ type: `${kind}.complete`, id }, showRejection);
  };
  const dialog = (
    <AlertDialog
      isOpen={pending !== null}
      onOpenChange={(open) => !open && setPending(null)}
      title={pending?.title ?? ""}
      description={pending?.description ?? ""}
      actionLabel="완료 처리"
      actionVariant="primary"
      cancelLabel="취소"
      onAction={() => {
        if (pending) dispatch(pending.complete, showRejection);
        setPending(null);
      }}
    />
  );
  return { toggle, dialog };
}
