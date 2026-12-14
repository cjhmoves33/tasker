import { describe, expect, it, vi } from "vitest";
import type { MenuBarTask } from "../shared/domain";
import { createMenuBarIcon } from "./menuBarIcon";

// 테스트는 Electron 밖에서 돈다. 메뉴는 받은 항목을 그대로 담게 하고, 아이콘(Tray)은 만들지 않는다(hasIcon: false)
vi.mock("electron", () => ({
  Menu: { buildFromTemplate: (template: unknown) => ({ items: template }) },
  Tray: class {},
  app: { quit: () => {} },
  nativeImage: {},
}));

/** 오늘 묶음에 할 일을 넣은 메뉴에서 할 일 항목의 글자와 툴팁 */
function taskItems(...tasks: MenuBarTask[]) {
  const icon = createMenuBarIcon({ check: () => {}, open: () => {}, show: () => {} }, { hasIcon: false });
  icon.update({ groups: [{ kind: "scheduled", tasks }], more: 0, total: tasks.length });
  return icon
    .menu()
    .items.filter((item) => item.type === "checkbox")
    .map(({ label, toolTip }) => (toolTip ? { label, toolTip } : { label }));
}

const task = (title: string, time: string | null = null): MenuBarTask => ({ id: title, title, time });

describe("메뉴 막대 아이콘 메뉴의 할 일 항목 글자", () => {
  it("시각이 있으면 이름 앞에 붙인다", () => {
    expect(taskItems(task("스탠드업", "09:30"), task("메일 정리"))).toEqual([
      { label: "09:30 스탠드업" },
      { label: "메일 정리" },
    ]);
  });

  it("macOS 메뉴는 글자 속 &를 단축키 표시로 보고 지우므로(&&는 & 하나) &를 두 번 써서 그대로 보이게 한다", () => {
    expect(taskItems(task("R&D 회의", "10:00"), task("A && B"))).toEqual([
      { label: "10:00 R&&D 회의" },
      { label: "A &&&& B" },
    ]);
  });

  it("40글자를 넘는 이름은 39글자와 …로 줄이고 툴팁에 전체 이름을 둔다. 40글자까지는 그대로다", () => {
    const forty = "가".repeat(40);
    const long = `${"가".repeat(39)}나다`;

    expect(taskItems(task(forty), task(long, "09:00"))).toEqual([
      { label: forty },
      { label: `09:00 ${"가".repeat(39)}…`, toolTip: long },
    ]);
  });

  it("줄일 때는 자소 묶음 단위로 세어 이모지나 조합 글자를 가르지 않는다", () => {
    const family = "👨‍👩‍👧";
    const decomposed = "가".normalize("NFD");
    const long = family.repeat(41);

    expect(taskItems(task(long), task(decomposed.repeat(40)))).toEqual([
      { label: `${family.repeat(39)}…`, toolTip: long },
      { label: decomposed.repeat(40) },
    ]);
  });
});
