import { describe, expect, it, vi } from "vitest";
import type { MenuBarTask } from "../shared/domain";
import { createMenuBarIcon } from "./menuBarIcon";

vi.mock("electron", () => ({
  Menu: { buildFromTemplate: (template: unknown) => ({ items: template }) },
  Tray: class {},
  app: { quit: () => {} },
  nativeImage: {},
}));

const noActions = { check: () => {}, open: () => {}, show: () => {} };

function checkItemLabels(...tasks: MenuBarTask[]) {
  const icon = createMenuBarIcon(noActions, { hasIcon: false });
  icon.update({ groups: [{ kind: "scheduled", tasks }], more: 0, total: tasks.length });
  return icon
    .menu()
    .items.filter((item) => item.type === "checkbox")
    .map(({ label, toolTip }) => (toolTip ? { label, toolTip } : { label }));
}

const task = (title: string, time: string | null = null): MenuBarTask => ({ id: title, title, time });

describe("메뉴 막대 아이콘", () => {
  it("아이콘 옆 글자는 오늘 남은 할 일 수다. 0이면 숫자 없이 비운다", () => {
    const icon = createMenuBarIcon(noActions, { hasIcon: false });
    icon.update({ groups: [{ kind: "scheduled", tasks: [task("스탠드업")] }], more: 0, total: 1 });
    expect(icon.title()).toBe("1");

    icon.update({ groups: [], more: 0, total: 0 });
    expect(icon.title()).toBe("");
  });

  it("할 일 항목을 누르면 화면에 그 id를 알리고, Electron이 누르기 전에 켠 체크 표시는 끈다", () => {
    const checked: string[] = [];
    const icon = createMenuBarIcon({ ...noActions, check: (id) => checked.push(id) }, { hasIcon: false });
    icon.update({ groups: [{ kind: "scheduled", tasks: [task("스탠드업")] }], more: 0, total: 1 });
    const item = icon.menu().items.find((i) => i.type === "checkbox");
    const toggledByElectron = { checked: true };

    if (item) Reflect.apply(item.click, undefined, [toggledByElectron]);

    expect(checked).toEqual(["스탠드업"]);
    expect(toggledByElectron.checked).toBe(false);
  });
});

describe("메뉴 막대 아이콘 메뉴의 할 일 항목 글자", () => {
  it("시각이 있으면 제목 앞에 붙인다", () => {
    expect(checkItemLabels(task("스탠드업", "09:30"), task("메일 정리"))).toEqual([
      { label: "09:30 스탠드업" },
      { label: "메일 정리" },
    ]);
  });

  it("macOS 메뉴는 글자 속 &를 단축키 표시로 보고 지우므로(&&는 & 하나) &를 두 번 써서 그대로 보이게 한다", () => {
    expect(checkItemLabels(task("R&D 회의", "10:00"), task("A && B"))).toEqual([
      { label: "10:00 R&&D 회의" },
      { label: "A &&&& B" },
    ]);
  });

  it("40글자를 넘는 제목은 39글자와 …로 줄이고 툴팁에 전체 제목을 둔다. 40글자까지는 그대로다", () => {
    const forty = "가".repeat(40);
    const long = `${"가".repeat(39)}나다`;

    expect(checkItemLabels(task(forty), task(long, "09:00"))).toEqual([
      { label: forty },
      { label: `09:00 ${"가".repeat(39)}…`, toolTip: long },
    ]);
  });

  it("줄일 때는 자소 묶음 단위로 세어 이모지나 조합 글자를 가르지 않는다", () => {
    const family = "👨‍👩‍👧";
    const decomposed = "가".normalize("NFD");
    const long = family.repeat(41);

    expect(checkItemLabels(task(long), task(decomposed.repeat(40)))).toEqual([
      { label: `${family.repeat(39)}…`, toolTip: long },
      { label: decomposed.repeat(40) },
    ]);
  });
});
