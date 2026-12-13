import type { LoginItemStatus } from "../../../shared/ipc";

/**
 * 앱이 로그인 항목을 스스로 등록할 수 있는가(spec-v3 "맥 켤 때 자동 실행").
 * 설치본 실측(조사 문서 6장 B)에서 ad-hoc 서명으로는 등록이 아예 안 되는 것으로 나오면 false로 바꾼다.
 * 그러면 설정 화면은 켜기 칸을 숨기고 시스템 설정에서 직접 추가하는 안내만 둔다(사용자 이야기 48). 이 분기는 여기 한 군데다.
 */
const CAN_REGISTER_LOGIN_ITEM = true;

/** OS에서 읽은 상태. 읽기가 실패하면 'unreadable' */
export type LoginItemRead = LoginItemStatus | "unreadable";

/** 마지막으로 켜기 칸을 눌러 바라던 것. 설정 화면을 연 뒤 아직 누르지 않았으면 null */
export type LoginItemTry = "on" | "off" | null;

/**
 * 자동 실행 구역에 띄울 안내
 * - failedOn: 켰는데 OS가 켜진 상태로 돌려주지 않았다 → 시스템 설정에서 직접 추가
 * - approve: 등록됐지만 macOS가 승인을 기다린다 → 시스템 설정에서 허용
 * - failedOff: 껐는데 여전히 켜져 있다 → 시스템 설정에서 직접 빼기
 * - unreadable: 상태를 읽지 못했다 → 시스템 설정에서 확인
 * - manual: 앱이 등록할 수 없는 환경(CAN_REGISTER_LOGIN_ITEM false) → 켜기 칸 대신 직접 추가
 */
export type LoginItemGuide = "failedOn" | "approve" | "failedOff" | "unreadable" | "manual";

type LoginItemView = {
  /** 켜기 칸을 두는가 */
  hasSwitch: boolean;
  /** 켜기 칸이 켜져 있는가. OS가 켜진 상태(enabled)로 돌려준 때만 켠다 */
  isOn: boolean;
  guide: LoginItemGuide | null;
};

export function loginItemView(
  status: LoginItemRead,
  lastTry: LoginItemTry,
  canRegister = CAN_REGISTER_LOGIN_ITEM,
): LoginItemView {
  if (!canRegister)
    return { hasSwitch: false, isOn: false, guide: status === "requires-approval" ? "approve" : "manual" };
  if (status === "unreadable") return { hasSwitch: true, isOn: false, guide: "unreadable" };
  const isOn = status === "enabled";
  if (isOn) return { hasSwitch: true, isOn, guide: lastTry === "off" ? "failedOff" : null };
  if (status === "requires-approval") return { hasSwitch: true, isOn, guide: "approve" };
  return { hasSwitch: true, isOn, guide: lastTry === "on" ? "failedOn" : null };
}

/**
 * OS에서 상태를 다시 읽은 뒤의 "마지막으로 누른 것". 읽은 상태가 누른 것과 맞으면(OS가 확인했으면) 지운다.
 * - 켜기: enabled, 또는 requires-approval(등록은 받았고 승인을 기다린다. 허용 안내는 lastTry 없이도 늘 뜬다)
 * - 끄기: not-registered·not-found
 */
export function lastTryAfterRead(lastTry: LoginItemTry, status: LoginItemRead): LoginItemTry {
  if (lastTry === "on" && (status === "enabled" || status === "requires-approval")) return null;
  if (lastTry === "off" && (status === "not-registered" || status === "not-found")) return null;
  return lastTry;
}
