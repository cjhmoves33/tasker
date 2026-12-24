import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { Switch } from "@astryxdesign/core/Switch";
import { type TableColumn, Table, pixel } from "@astryxdesign/core/Table";
import { Heading, Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type Data, type DayOffEntry, type ISODate, daysOffYear, yearOf } from "../../../shared/domain";
import type { AiConnection, IpcResult } from "../../../shared/ipc";
import { claudeAppConfig, claudeCodeCommand } from "../app/aiConnection";
import { dayLabel } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import {
  type LoginItemGuide,
  type LoginItemRead,
  type LoginItemTry,
  lastTryAfterRead,
  loginItemView,
} from "../app/loginItem";
import { useAfterPress } from "../app/useAfterPress";
import type { Dispatch } from "../app/useTasker";
import { errorStatus, useRejectionToast } from "./common";

type Props = {
  data: Data;
  today: ISODate;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  dispatch: Dispatch;
};

const MARK_LABEL: Record<NonNullable<DayOffEntry["mark"]> | "holiday", string> = {
  holiday: "공휴일",
  added: "직접 더함",
  removed: "쉬는 날에서 뺌",
};

export function SettingsDialog({ data, today, isOpen, onOpenChange, dispatch }: Props) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={720} maxHeight="85dvh" data-app-undo="">
      <Layout
        header={<DialogHeader title="설정" onOpenChange={onOpenChange} />}
        content={
          <LayoutContent>
            {isOpen && (
              <VStack gap={6}>
                <LoginItemSettings />
                <Divider />
                <AiConnectionSettings />
                <Divider />
                <DaysOffSettings data={data} today={today} dispatch={dispatch} />
              </VStack>
            )}
          </LayoutContent>
        }
      />
    </Dialog>
  );
}

const LOGIN_ITEMS_PATH = "시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램";

const GUIDE_TEXT: Record<LoginItemGuide, { status: "info" | "warning"; title: string; description: string }> = {
  failedOn: {
    status: "warning",
    title: "자동 실행을 켜지 못했습니다",
    description: `${LOGIN_ITEMS_PATH}의 "로그인 시 열기" 목록 아래 + 단추를 눌러 응용 프로그램 폴더의 Tasker를 직접 추가하세요.`,
  },
  awaitingApproval: {
    status: "warning",
    title: "macOS의 승인이 필요합니다",
    description: `${LOGIN_ITEMS_PATH}에서 Tasker를 허용하세요. 허용한 뒤 이 화면으로 돌아오면 다시 읽습니다.`,
  },
  failedOff: {
    status: "warning",
    title: "자동 실행을 끄지 못했습니다",
    description: `${LOGIN_ITEMS_PATH}의 "로그인 시 열기" 목록에서 Tasker를 고르고 − 단추를 눌러 직접 빼세요.`,
  },
  unreadable: {
    status: "warning",
    title: "자동 실행 상태를 읽지 못했습니다",
    description: `${LOGIN_ITEMS_PATH}의 "로그인 시 열기" 목록에서 Tasker가 있는지 확인하세요.`,
  },
  cannotRegister: {
    status: "info",
    title: "시스템 설정에서 직접 추가하세요",
    description: `${LOGIN_ITEMS_PATH}의 "로그인 시 열기" 목록 아래 + 단추를 눌러 응용 프로그램 폴더의 Tasker를 추가하세요.`,
  },
};

async function readLoginItem(): Promise<LoginItemRead> {
  const result = await window.tasker.getLoginItem();
  return result.ok ? result.value : "unreadable";
}

function LoginItemSettings() {
  const [status, setStatus] = useState<LoginItemRead | null>(null);
  const [lastTry, setLastTry] = useState<LoginItemTry>("none");
  const [pending, setPending] = useState<boolean | null>(null);

  const show = useCallback((next: LoginItemRead) => {
    setStatus(next);
    setLastTry((t) => lastTryAfterRead(t, next));
  }, []);

  useEffect(() => {
    let isClosed = false;
    const refresh = () => {
      void readLoginItem().then((next) => {
        if (!isClosed) show(next);
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      isClosed = true;
      window.removeEventListener("focus", refresh);
    };
  }, [show]);

  const change = async (on: boolean) => {
    setPending(on);
    setLastTry(on ? "on" : "off");
    const result = await window.tasker.setLoginItem(on);
    if (result.ok) show(result.value);
    else show(await readLoginItem());
    setPending(null);
  };

  const view = status === null ? null : loginItemView(status, lastTry);
  const guide = view?.guide ? GUIDE_TEXT[view.guide] : null;

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={3}>자동 실행</Heading>
        <Text size="sm" color="secondary">
          맥에 로그인할 때 Tasker 창과 메뉴 막대 아이콘을 함께 엽니다. 이 설정은 macOS 로그인 항목에 있어서 실행
          취소되지 않습니다.
        </Text>
      </VStack>

      {(view === null || view.hasSwitch) && (
        <Switch
          label="맥 켤 때 자동 실행"
          value={pending ?? view?.isOn ?? false}
          onChange={(on) => void change(on)}
          isLoading={pending !== null}
          isDisabled={view === null || pending !== null}
        />
      )}

      {guide && (
        <Banner
          status={guide.status}
          title={guide.title}
          description={guide.description}
          endContent={
            <Button
              label="로그인 항목 설정 열기"
              size="sm"
              onClick={() => void window.tasker.openLoginItemsSettings()}
            />
          }
        />
      )}
    </VStack>
  );
}

function AiConnectionSettings() {
  const [connection, setConnection] = useState<AiConnection | null>(null);
  const [pending, setPending] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const show = useCallback((result: IpcResult<AiConnection>) => {
    if (result.ok) setConnection(result.value);
    setProblem(result.ok ? null : result.reason);
  }, []);

  useEffect(() => {
    let isClosed = false;
    void window.tasker.getAiConnection().then((result) => {
      if (!isClosed) show(result);
    });
    return () => {
      isClosed = true;
    };
  }, [show]);

  const change = async (on: boolean) => {
    setPending(on);
    show(await window.tasker.setAiConnection(on));
    setPending(null);
  };

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={3}>AI 연결</Heading>
        <Text size="sm" color="secondary">
          Claude Code나 Claude 앱에서 말로 할 일과 업무를 조회·추가·수정·완료·삭제합니다. AI가 읽은 내용은 메모까지 그
          AI 회사의 서버로 갑니다.
        </Text>
      </VStack>

      <Switch
        label="AI 연결"
        value={pending ?? connection?.isOn ?? false}
        onChange={(on) => void change(on)}
        isLoading={pending !== null}
        isDisabled={connection === null || pending !== null}
      />

      {problem && <Banner status="warning" title="AI 연결을 바꾸지 못했습니다" description={problem} />}

      {connection?.isOn && (
        <>
          <VStack gap={2}>
            <Text weight="semibold">Claude Code에 연결하기</Text>
            <Text size="sm" color="secondary">
              터미널에서 이 명령을 한 번 실행한 뒤 Claude Code를 새로 시작하세요.
            </Text>
            <CodeBlock code={claudeCodeCommand(connection.launch)} size="sm" width="100%" isWrapped />
          </VStack>
          <VStack gap={2}>
            <Text weight="semibold">Claude 앱에 연결하기</Text>
            <Text size="sm" color="secondary">
              메뉴 막대의 Claude &gt; Settings… &gt; Developer &gt; Edit Config로 여는 파일에 넣고, Claude 앱을
              종료했다가 다시 여세요. 파일에 mcpServers가 이미 있으면 그 안에 tasker 부분만 더하세요.
            </Text>
            <CodeBlock code={claudeAppConfig(connection.launch)} size="sm" width="100%" isWrapped />
          </VStack>
        </>
      )}
    </VStack>
  );
}

function DaysOffSettings({ data, today, dispatch }: Omit<Props, "isOpen" | "onOpenChange">) {
  const [year, setYear] = useState(() => yearOf(today));
  const [date, setDate] = useState<ISODateString | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const shownError = useAfterPress(error);
  const rejectionToast = useRejectionToast();
  const view = useMemo(() => daysOffYear(data, year, KOREAN_HOLIDAYS), [data, year]);

  const add = () => {
    if (!date) return setError("더할 날짜를 골라 주세요.");
    const dateYear = yearOf(date);
    if (daysOffYear(data, dateYear, KOREAN_HOLIDAYS).days.some((d) => d.date === date && d.dayOff))
      return setError("이미 쉬는 날입니다.");
    dispatch({ type: "dayOff.add", date }, (failed) => {
      setError(failed);
      if (failed) return;
      setYear(dateYear);
      setDate(undefined);
    });
  };

  const isNarrow = useMediaQuery("(width < 560px)");
  const columns: TableColumn<DayOffEntry>[] = [
    {
      key: "date",
      header: "날짜",
      width: pixel(isNarrow ? 100 : 140),
      renderCell: (d) => (
        <HStack align="center">
          <Text size="sm" color={d.dayOff ? "error" : "secondary"} hasTabularNumbers textWrap="nowrap">
            {dayLabel(d.date)}
          </Text>
        </HStack>
      ),
    },
    {
      key: "holiday",
      header: "이름",
      renderCell: (d) => (
        <Text size="sm" color={d.holiday ? "primary" : "secondary"}>
          {d.holiday ?? (d.mark === "added" ? "직접 더한 쉬는 날" : "공휴일 목록에 없는 날")}
        </Text>
      ),
    },
    {
      key: "mark",
      header: "구분",
      width: pixel(130),
      renderCell: (d) => (
        <Text size="sm" color="secondary" textWrap="nowrap">
          {MARK_LABEL[d.mark ?? "holiday"]}
        </Text>
      ),
    },
    {
      key: "action",
      header: "",
      width: pixel(isNarrow ? 130 : 150),
      align: "end",
      renderCell: (d) => {
        const label = d.mark === "removed" ? "다시 쉬는 날로" : "쉬는 날에서 빼기";
        const command =
          d.mark === null
            ? ({ type: "dayOff.remove", date: d.date } as const)
            : ({ type: "dayOff.cancel", date: d.date } as const);
        return (
          <Button label={label} size="sm" variant="ghost" onClick={() => dispatch(command, rejectionToast)}>
            <Text size="sm" color="secondary" textWrap="nowrap">
              {label}
            </Text>
          </Button>
        );
      },
    },
  ];

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={3}>쉬는 날</Heading>
        <Text size="sm" color="secondary">
          회사 휴무나 연차는 더하고, 공휴일에 출근하는 날은 빼세요. 평일인 쉬는 날만 남은 영업일에서 빠집니다.
        </Text>
      </VStack>

      <HStack gap={4} align="end" justify="between" wrap="wrap">
        <HStack gap={2} align="center">
          <IconButton
            label="이전 해"
            icon={<Icon icon={ChevronLeft} />}
            variant="ghost"
            size="sm"
            onClick={() => setYear((y) => y - 1)}
          />
          <Text weight="semibold" hasTabularNumbers>
            {year}년
          </Text>
          <IconButton
            label="다음 해"
            icon={<Icon icon={ChevronRight} />}
            variant="ghost"
            size="sm"
            onClick={() => setYear((y) => y + 1)}
          />
        </HStack>
        <HStack gap={2} align="end">
          <DateInput
            label="쉬는 날로 더할 날짜"
            placeholder="날짜 고르기"
            value={date}
            onChange={(v) => {
              setDate(v ?? undefined);
              setError(null);
            }}
            status={errorStatus(shownError)}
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
        columns={isNarrow ? columns.filter(({ key }) => key !== "mark") : columns}
        idKey="date"
        density="compact"
        emptyState={<EmptyState title="쉬는 날이 없습니다" description="위에서 날짜를 골라 더하세요." isCompact />}
      />
    </VStack>
  );
}
