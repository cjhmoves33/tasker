import type { LoginItemStatus } from "../../../shared/ipc";

// ad-hoc 서명한 설치본도 macOS가 로그인 항목으로 받아 준다(실측). 다시 설치한 뒤 받지 않으면 false로 바꾼다.
const CAN_REGISTER_LOGIN_ITEM = true;

export type LoginItemRead = LoginItemStatus | "unreadable";

export type LoginItemTry = "on" | "off" | "none";

export type LoginItemGuide = "failedOn" | "awaitingApproval" | "failedOff" | "unreadable" | "cannotRegister";

type LoginItemView = {
  hasSwitch: boolean;
  isOn: boolean;
  guide: LoginItemGuide | null;
};

export function loginItemView(
  status: LoginItemRead,
  lastTry: LoginItemTry,
  canRegister = CAN_REGISTER_LOGIN_ITEM,
): LoginItemView {
  if (!canRegister)
    return {
      hasSwitch: false,
      isOn: false,
      guide: status === "requires-approval" ? "awaitingApproval" : "cannotRegister",
    };
  if (status === "unreadable") return { hasSwitch: true, isOn: false, guide: "unreadable" };
  const isOn = status === "enabled";
  if (isOn) return { hasSwitch: true, isOn, guide: lastTry === "off" ? "failedOff" : null };
  if (status === "requires-approval") return { hasSwitch: true, isOn, guide: "awaitingApproval" };
  return { hasSwitch: true, isOn, guide: lastTry === "on" ? "failedOn" : null };
}

export function lastTryAfterRead(lastTry: LoginItemTry, status: LoginItemRead): LoginItemTry {
  if (lastTry === "on" && (status === "enabled" || status === "requires-approval")) return "none";
  if (lastTry === "off" && (status === "not-registered" || status === "not-found")) return "none";
  return lastTry;
}
