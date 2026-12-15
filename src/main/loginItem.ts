import { app } from "electron";
import type { LoginItemStatus } from "../shared/ipc";
import { loginItemStatusFrom } from "./security";

// 시스템 설정 로그인 항목 화면(LoginItems.appex)의 주소. Electron에는 SMAppService.openSystemSettingsLoginItems()가 없다.
export const LOGIN_ITEMS_SETTINGS_URL = "x-apple.systempreferences:com.apple.LoginItems-Settings.extension";

type LoginItem = {
  read(): LoginItemStatus;
  set(on: boolean): LoginItemStatus;
};

function osLoginItem(): LoginItem {
  const read = (): LoginItemStatus => {
    const raw = app.getLoginItemSettings().status;
    const status = loginItemStatusFrom(raw);
    if (!status) throw new Error(`알 수 없는 로그인 항목 상태입니다: ${String(raw)}`);
    return status;
  };
  return {
    read,
    set(on) {
      // 등록·해제가 실패해도 Electron은 결과를 버리고 로그만 남긴다.
      app.setLoginItemSettings({ openAtLogin: on });
      return read();
    },
  };
}

// 개발 실행의 Electron.app(com.github.Electron)을 등록하면 다른 Electron 프로젝트와 섞인다.
function fakeLoginItem(statusWhenOn: LoginItemStatus): LoginItem {
  let status: LoginItemStatus = "not-registered";
  return {
    read: () => status,
    set(on) {
      status = on ? statusWhenOn : "not-registered";
      console.log("[login-item]", on ? "켜기(흉내)" : "끄기(흉내)", "→", status);
      return status;
    },
  };
}

export function createLoginItem({
  isPackaged,
  devStatusWhenOn,
}: {
  isPackaged: boolean;
  devStatusWhenOn: string | undefined;
}): LoginItem {
  if (isPackaged) return osLoginItem();
  const statusWhenOn = loginItemStatusFrom(devStatusWhenOn);
  if (devStatusWhenOn !== undefined && !statusWhenOn)
    console.warn("[login-item] TASKER_LOGIN_ITEM 값을 모릅니다. enabled로 흉내 냅니다:", devStatusWhenOn);
  return fakeLoginItem(statusWhenOn ?? "enabled");
}
