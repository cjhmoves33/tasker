import { app } from "electron";
import type { LoginItemStatus } from "../shared/ipc";
import { loginItemStatusFrom } from "./security";

/**
 * 시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램을 여는 주소.
 * Apple `SMAppService.openSystemSettingsLoginItems()`에 해당하는 API가 Electron에는 없어 주소로 연다.
 * `x-apple.systempreferences`는 시스템 설정 앱이 받는 스킴이고(`System Settings.app` Info.plist `CFBundleURLTypes`),
 * 뒤의 이름은 로그인 항목 설정 확장(`LoginItems.appex`)의 번들 ID다. macOS 시스템 라이브러리 안에도 같은 주소 글자가 있다.
 */
export const LOGIN_ITEMS_SETTINGS_URL = "x-apple.systempreferences:com.apple.LoginItems-Settings.extension";

/** 맥 켤 때 자동 실행: macOS 로그인 항목을 읽고 바꾼다. 상태는 OS에 있고 앱 데이터가 아니다 */
export type LoginItem = {
  read(): LoginItemStatus;
  /** 켜거나(등록) 끄고(해제) 곧바로 다시 읽은 상태를 돌려준다 */
  set(on: boolean): LoginItemStatus;
};

/** 실제 OS 로그인 항목(SMAppService.mainApp). 패키지 앱에서만 쓴다 */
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
      // 등록·해제가 실패해도 JS로는 아무것도 오지 않는다(Electron이 결과를 버리고 "Unable to set login item" 로그만 남김,
      // docs/research/macos-menubar-login-item.md 3.1). 그래서 곧바로 다시 읽은 상태로 켜졌는지 판단한다.
      app.setLoginItemSettings({ openAtLogin: on });
      return read();
    },
  };
}

/**
 * 개발 실행용 흉내. 개발용 Electron.app(번들 ID com.github.Electron)을 등록하면 다른 Electron 프로젝트와 섞이므로
 * 개발 실행에서는 OS 로그인 항목을 읽지도 바꾸지도 않는다(조사 문서 6장).
 * `onRegister`는 켰을 때 OS가 돌려줄 상태다. 처음에는 꺼져 있고(not-registered), 끄면 다시 not-registered가 된다.
 * 상태는 이 실행 동안만 기억한다.
 */
function fakeLoginItem(onRegister: LoginItemStatus): LoginItem {
  let status: LoginItemStatus = "not-registered";
  return {
    read: () => status,
    set(on) {
      status = on ? onRegister : "not-registered";
      console.log("[login-item]", on ? "켜기(흉내)" : "끄기(흉내)", "→", status);
      return status;
    },
  };
}

/**
 * 패키지 앱은 실제 OS 로그인 항목을, 개발 실행은 흉내를 쓴다.
 * 개발용 장치 TASKER_LOGIN_ITEM(docs/design/modules.md 5장): 켰을 때 OS가 돌려줄 상태. 없거나 모르는 값이면 enabled.
 */
export function createLoginItem({
  isPackaged,
  devValue,
}: {
  isPackaged: boolean;
  devValue: string | undefined;
}): LoginItem {
  if (isPackaged) return osLoginItem();
  const onRegister = loginItemStatusFrom(devValue);
  if (devValue !== undefined && !onRegister)
    console.warn("[login-item] TASKER_LOGIN_ITEM 값을 모릅니다. enabled로 흉내 냅니다:", devValue);
  return fakeLoginItem(onRegister ?? "enabled");
}
