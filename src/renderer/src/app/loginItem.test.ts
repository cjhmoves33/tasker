import { describe, expect, it } from "vitest";
import { lastTryAfterRead, loginItemView } from "./loginItem";

describe("맥 켤 때 자동 실행 구역에 보일 것", () => {
  it("설정 화면을 열 때는 OS가 돌려준 상태 그대로 보이고, 켜진 것은 enabled뿐이다", () => {
    expect(loginItemView("enabled", "none")).toEqual({ hasSwitch: true, isOn: true, guide: null });
    expect(loginItemView("not-registered", "none")).toEqual({ hasSwitch: true, isOn: false, guide: null });
    expect(loginItemView("not-found", "none")).toEqual({ hasSwitch: true, isOn: false, guide: null });
  });

  it("켜서 enabled가 돌아오면 켠 채로 두고 안내가 없다", () => {
    expect(loginItemView("enabled", "on")).toEqual({ hasSwitch: true, isOn: true, guide: null });
  });

  it("켰는데 켜진 상태로 돌아오지 않으면 칸을 끄고 직접 추가하는 안내를 띄운다", () => {
    expect(loginItemView("not-registered", "on")).toEqual({ hasSwitch: true, isOn: false, guide: "failedOn" });
    expect(loginItemView("not-found", "on")).toEqual({ hasSwitch: true, isOn: false, guide: "failedOn" });
  });

  it("승인 대기면 칸을 끄고 허용하라는 안내를 띄운다. 열 때 읽은 상태여도 같다", () => {
    expect(loginItemView("requires-approval", "on")).toEqual({
      hasSwitch: true,
      isOn: false,
      guide: "awaitingApproval",
    });
    expect(loginItemView("requires-approval", "none")).toEqual({
      hasSwitch: true,
      isOn: false,
      guide: "awaitingApproval",
    });
  });

  it("끄고 not-registered가 돌아오면 안내가 없고, 여전히 켜져 있으면 켠 채로 두고 직접 빼는 안내를 띄운다", () => {
    expect(loginItemView("not-registered", "off")).toEqual({ hasSwitch: true, isOn: false, guide: null });
    expect(loginItemView("enabled", "off")).toEqual({ hasSwitch: true, isOn: true, guide: "failedOff" });
  });

  it("상태를 읽지 못하면 칸을 끄고 시스템 설정에서 확인하라는 안내를 띄운다", () => {
    expect(loginItemView("unreadable", "none")).toEqual({ hasSwitch: true, isOn: false, guide: "unreadable" });
    expect(loginItemView("unreadable", "on")).toEqual({ hasSwitch: true, isOn: false, guide: "unreadable" });
  });

  it("앱이 등록할 수 없는 환경이면 켜기 칸 없이 직접 추가하는 안내만 둔다(승인 대기면 허용 안내)", () => {
    expect(loginItemView("not-registered", "none", false)).toEqual({
      hasSwitch: false,
      isOn: false,
      guide: "cannotRegister",
    });
    expect(loginItemView("unreadable", "none", false)).toEqual({
      hasSwitch: false,
      isOn: false,
      guide: "cannotRegister",
    });
    expect(loginItemView("requires-approval", "none", false)).toEqual({
      hasSwitch: false,
      isOn: false,
      guide: "awaitingApproval",
    });
  });

  describe("OS가 확인한 뒤에는 마지막으로 누른 것을 지운다", () => {
    it("켜서 enabled로 확인했으면, 나중에 시스템 설정에서 빼고 돌아와 다시 읽어도 실패 안내가 없다", () => {
      const lastTry = lastTryAfterRead("on", "enabled");
      expect(loginItemView("enabled", lastTry)).toEqual({ hasSwitch: true, isOn: true, guide: null });
      expect(loginItemView("not-registered", lastTryAfterRead(lastTry, "not-registered"))).toEqual({
        hasSwitch: true,
        isOn: false,
        guide: null,
      });
    });

    it("꺼서 꺼진 것으로 확인했으면, 나중에 시스템 설정에서 다시 켜고 돌아와도 실패 안내가 없다", () => {
      for (const off of ["not-registered", "not-found"] as const) {
        const lastTry = lastTryAfterRead("off", off);
        expect(loginItemView("enabled", lastTryAfterRead(lastTry, "enabled"))).toEqual({
          hasSwitch: true,
          isOn: true,
          guide: null,
        });
      }
    });

    it("켜서 승인 대기가 되면 OS가 등록을 받은 것이다. 허용 안내는 그대로고, 나중에 빼도 실패 안내가 없다", () => {
      const lastTry = lastTryAfterRead("on", "requires-approval");
      expect(loginItemView("requires-approval", lastTry)).toEqual({
        hasSwitch: true,
        isOn: false,
        guide: "awaitingApproval",
      });
      expect(loginItemView("not-registered", lastTryAfterRead(lastTry, "not-registered"))).toEqual({
        hasSwitch: true,
        isOn: false,
        guide: null,
      });
    });

    it("요청대로 되지 않았거나 읽지 못했으면 그대로 두어 안내가 남는다. 시스템 설정에서 직접 고치고 돌아오면 지운다", () => {
      expect(lastTryAfterRead("on", "not-registered")).toBe("on");
      expect(lastTryAfterRead("on", "not-found")).toBe("on");
      expect(lastTryAfterRead("off", "enabled")).toBe("off");
      expect(lastTryAfterRead("on", "unreadable")).toBe("on");
      expect(lastTryAfterRead("off", "unreadable")).toBe("off");
      expect(lastTryAfterRead("none", "enabled")).toBe("none");
      expect(lastTryAfterRead("on", "enabled")).toBe("none");
    });
  });
});
