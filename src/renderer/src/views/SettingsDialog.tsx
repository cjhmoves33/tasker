import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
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
import { dayLabel } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import {
  type LoginItemGuide,
  type LoginItemRead,
  type LoginItemTry,
  lastTryAfterRead,
  loginItemView,
} from "../app/loginItem";
import type { Dispatch } from "../app/useTasker";
import { ToneText, errorStatus } from "./common";

type Props = {
  data: Data;
  today: ISODate;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  dispatch: Dispatch;
};

/** 줄의 구분: 공휴일 목록 그대로인지, 직접 더하거나 뺐는지 */
const MARK_LABEL: Record<NonNullable<DayOffEntry["mark"]> | "holiday", string> = {
  holiday: "공휴일",
  added: "직접 더함",
  removed: "쉬는 날에서 뺌",
};

/**
 * 설정 화면(⌘,, 앱 메뉴 "설정…"). 새 창을 만들지 않고 앱 화면 안에 띄운다(docs/spec-v2.md 모듈과 경계).
 * 구역은 "자동 실행"(macOS 로그인 항목, 앱 데이터 아님)과 "쉬는 날"(앱 데이터, 명령이라 실행 취소 한 단계) 둘이다.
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
        content={
          <LayoutContent>
            {/* 열 때마다 구역을 새로 그린다. 자동 실행 구역은 그때 OS에서 상태를 다시 읽는다 */}
            {isOpen && (
              <VStack gap={6}>
                <LoginItemSettings />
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

/** 시스템 설정의 로그인 항목 화면 경로. macOS 26 한국어 화면의 이름을 따른다(LoginItems.appex 문구) */
const LOGIN_ITEMS_PATH = "시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램";

/** 자동 실행 구역의 안내 문구. 모두 시스템 설정에서 직접 하는 방법과 그 화면을 여는 버튼을 함께 둔다 */
const GUIDE_TEXT: Record<LoginItemGuide, { status: "info" | "warning"; title: string; description: string }> = {
  failedOn: {
    status: "warning",
    title: "자동 실행을 켜지 못했습니다",
    description: `${LOGIN_ITEMS_PATH}의 "로그인 시 열기" 목록 아래 + 단추를 눌러 응용 프로그램 폴더의 Tasker를 직접 추가하세요.`,
  },
  approve: {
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
  manual: {
    status: "info",
    title: "시스템 설정에서 직접 추가하세요",
    description: `${LOGIN_ITEMS_PATH}의 "로그인 시 열기" 목록 아래 + 단추를 눌러 응용 프로그램 폴더의 Tasker를 추가하세요.`,
  },
};

/**
 * 설정 "자동 실행": 맥 켤 때 자동 실행을 켜고 끈다(사용자 이야기 45~48).
 * 상태는 macOS 로그인 항목에 있고 앱 데이터가 아니다. 실행 취소 대상이 아니고 data.json에 들어가지 않는다.
 * 그려질 때(설정 화면을 열 때마다)와 창이 다시 포커스를 받을 때(시스템 설정에 다녀왔을 때) OS에서 읽는다.
 * 켜고 끌 때도 main이 등록·해제한 뒤 곧바로 다시 읽은 상태를 그대로 보인다. 무엇을 보일지는 app/loginItem의 loginItemView가 정한다.
 */
/** OS에서 로그인 항목 상태를 읽는다. 읽지 못하면 "unreadable" */
async function readLoginItem(): Promise<LoginItemRead> {
  const result = await window.tasker.getLoginItem();
  return result.ok ? result.value : "unreadable";
}

function LoginItemSettings() {
  // null: 아직 읽는 중
  const [status, setStatus] = useState<LoginItemRead | null>(null);
  const [lastTry, setLastTry] = useState<LoginItemTry>(null);
  // 켜거나 끄는 중이면 누른 값. 그동안 칸은 누른 쪽으로 보이고 돌아가는 표시를 띄운다
  const [pending, setPending] = useState<boolean | null>(null);

  // 읽은 상태를 보이고, 마지막으로 누른 것과 맞으면 그것을 지운다(lastTryAfterRead). 시스템 설정에서 바꾸고 돌아와도 거짓 실패 안내가 뜨지 않는다
  const show = useCallback((next: LoginItemRead) => {
    setStatus(next);
    setLastTry((t) => lastTryAfterRead(t, next));
  }, []);

  // OS의 로그인 항목은 React 밖의 상태라 Effect로 맞춘다. 설정 화면이 닫힌 뒤에 온 답은 버린다(react.dev "Fetching data")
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

/** 설정 "쉬는 날": 연도별 공휴일과 직접 더하거나 뺀 날을 보고 고친다(사용자 이야기 63~66) */
function DaysOffSettings({ data, today, dispatch }: Omit<Props, "isOpen" | "onOpenChange">) {
  const [year, setYear] = useState(() => yearOf(today));
  const [date, setDate] = useState<ISODateString | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const view = useMemo(() => daysOffYear(data, year, KOREAN_HOLIDAYS), [data, year]);

  const add = () => {
    if (!date) return setError("더할 날짜를 골라 주세요.");
    // 이미 쉬는 날이면 더해도 바뀌는 것이 없다. 실행 취소 단계만 생기지 않도록 알리고 만다
    const dateYear = yearOf(date);
    if (daysOffYear(data, dateYear, KOREAN_HOLIDAYS).days.some((d) => d.date === date && d.dayOff))
      return setError("이미 쉬는 날입니다.");
    const failed = dispatch({ type: "dayOff.add", date });
    setError(failed);
    if (failed) return;
    // 더한 날이 보이도록 그 해로 간다
    setYear(dateYear);
    setDate(undefined);
  };

  const columns: TableColumn<DayOffEntry>[] = [
    {
      key: "date",
      header: "날짜",
      width: pixel(140),
      renderCell: (d: DayOffEntry) => (
        // 쉬는 날은 캘린더처럼 빨갛게 보인다(calendar.css의 tk-day-off와 같은 토큰)
        <ToneText tone={d.dayOff ? "error" : "neutral"}>
          <Text size="sm" color="inherit" hasTabularNumbers textWrap="nowrap">
            {dayLabel(d.date)}
          </Text>
        </ToneText>
      ),
    },
    {
      key: "holiday",
      header: "이름",
      renderCell: (d: DayOffEntry) => (
        <Text size="sm" color={d.holiday ? "primary" : "secondary"}>
          {d.holiday ?? (d.mark === "added" ? "직접 더한 쉬는 날" : "공휴일 목록에 없는 날")}
        </Text>
      ),
    },
    {
      key: "mark",
      header: "구분",
      width: pixel(130),
      renderCell: (d: DayOffEntry) => (
        <Text size="sm" color="secondary" textWrap="nowrap">
          {MARK_LABEL[d.mark ?? "holiday"]}
        </Text>
      ),
    },
    {
      key: "action",
      header: "",
      width: pixel(150),
      align: "end",
      // 줄마다 되풀이되는 버튼이라 글자를 보조 글자(sm, secondary)로 옅게 둔다. 표에서 날짜·이름보다 먼저 눈에 띄지 않게
      renderCell: (d: DayOffEntry) => {
        // 공휴일은 쉬는 날에서 빼고(dayOff.remove), 직접 더하거나 뺀 날은 그 표시를 지운다(dayOff.cancel). 확인창의 "취소"나 "실행 취소"와 섞이지 않게 일어날 일을 이름으로 쓴다
        const label = d.mark === "removed" ? "다시 쉬는 날로" : "쉬는 날에서 빼기";
        const command =
          d.mark === null
            ? ({ type: "dayOff.remove", date: d.date } as const)
            : ({ type: "dayOff.cancel", date: d.date } as const);
        return (
          <Button label={label} size="sm" variant="ghost" onClick={() => dispatch(command)}>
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

      <HStack gap={4} align="end" justify="between">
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
  );
}
