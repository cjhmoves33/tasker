import { join } from "node:path";
import { Menu, type MenuItem, type MenuItemConstructorOptions, Tray, app, nativeImage } from "electron";
import type { MenuBarTask, MenuBarView } from "../shared/domain";
import type { MenuBarOpenTarget } from "../shared/ipc";
import { TODAY_GROUP_LABEL } from "../shared/labels";

const ICON_PATH = join(__dirname, "../../resources/trayTemplate.png");
// macOS는 이 GUID로 아이콘 자리를 기억한다. 바꾸면 사용자가 옮겨 둔 자리를 잃는다.
const TRAY_POSITION_GUID = "28D843A8-797D-4EC8-A97F-AD5C5DF05FDE";
const TITLE_MAX = 40;

type MenuBarActions = {
  check(taskId: string): void;
  open(target: MenuBarOpenTarget): void;
  show(): void;
};

const graphemes = new Intl.Segmenter("ko", { granularity: "grapheme" });

function itemLabel(task: MenuBarTask): { label: string; toolTip?: string } {
  const chars = Array.from(graphemes.segment(task.title), (s) => s.segment);
  const cut = chars.length > TITLE_MAX;
  const title = cut ? `${chars.slice(0, TITLE_MAX - 1).join("")}…` : task.title;
  const label = (task.time ? `${task.time} ${title}` : title).replaceAll("&", "&&");
  return cut ? { label, toolTip: task.title } : { label };
}

function checkItem(task: MenuBarTask, actions: MenuBarActions): MenuItemConstructorOptions {
  return {
    type: "checkbox",
    checked: false,
    ...itemLabel(task),
    click: (item: MenuItem) => {
      item.checked = false;
      actions.check(task.id);
    },
  };
}

function taskItems(view: MenuBarView | null, actions: MenuBarActions): MenuItemConstructorOptions[] {
  if (!view) return [];
  if (view.total === 0) return [{ label: "오늘 할 일 없음", enabled: false }];
  const items = view.groups.flatMap((g): MenuItemConstructorOptions[] => [
    { type: "header", label: TODAY_GROUP_LABEL[g.kind] },
    ...g.tasks.map((t) => checkItem(t, actions)),
  ]);
  if (view.more > 0) items.push({ label: `${view.more}개 더 보기`, click: () => actions.open("today") });
  return items;
}

function template(view: MenuBarView | null, actions: MenuBarActions): MenuItemConstructorOptions[] {
  const tasks = taskItems(view, actions);
  return [
    ...tasks,
    ...(tasks.length ? [{ type: "separator" } as const] : []),
    { label: "빠른 추가…", click: () => actions.open("quickAdd") },
    { label: "Tasker 열기", click: () => actions.show() },
    { type: "separator" },
    { label: "종료", click: () => app.quit() },
  ];
}

export type MenuBarIcon = {
  update(view: MenuBarView): void;
  title(): string;
  menu(): Menu;
};

export function createMenuBarIcon(actions: MenuBarActions, { hasIcon }: { hasIcon: boolean }): MenuBarIcon {
  const tray = hasIcon ? newTray() : null;
  let title = "";
  let menu = Menu.buildFromTemplate([]);

  const update = (view: MenuBarView | null) => {
    const count = view?.total ?? 0;
    title = count > 0 ? String(count) : "";
    // Electron 메뉴 항목의 글자는 만든 뒤 바꿀 수 없어 내용이 올 때마다 메뉴를 새로 만든다.
    menu = Menu.buildFromTemplate(template(view, actions));
    if (!tray) return;
    tray.setTitle(title, { fontType: "monospacedDigit" });
    tray.setToolTip(count > 0 ? `Tasker · 오늘 남은 할 일 ${count}개` : "Tasker");
    tray.setContextMenu(menu);
  };
  update(null);
  return { update, title: () => title, menu: () => menu };
}

function newTray(): Tray {
  const image = nativeImage.createFromPath(ICON_PATH);
  if (image.isEmpty()) console.error("[menu-bar] 아이콘 이미지를 읽지 못했습니다:", ICON_PATH);
  return new Tray(image, TRAY_POSITION_GUID);
}
