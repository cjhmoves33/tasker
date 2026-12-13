import { join } from "node:path";
import { Menu, type MenuItem, type MenuItemConstructorOptions, Tray, app, nativeImage } from "electron";
import type { MenuBarTask, MenuBarView } from "../shared/domain";
import type { MenuBarOpenTarget } from "../shared/ipc";
import { TODAY_GROUP_LABEL } from "../shared/labels";

// ─── 메뉴 막대 아이콘(spec-v3 "메뉴 막대 아이콘", 티켓 07) ─────────────────
// main은 OS 기능만 맡는다. 메뉴 내용은 화면이 도메인 menuBar 질의로 계산해 보내고(형식 확인은 security.ts menuBarViewFrom),
// 메뉴에서 한 체크와 창 열기는 화면에 알려 화면이 처리한다(ADR 0006: 화면이 데이터의 유일한 주인). 팝오버 창은 없다.

/** 템플릿 이미지(scripts/tray-icon.mjs로 만든 resources/trayTemplate.png, 옆의 @2x를 함께 읽는다). 패키지에서는 app.asar 안이다 */
const ICON_PATH = join(__dirname, "../../resources/trayTemplate.png");
/** 다시 실행해도 아이콘이 같은 자리에 서게 하는 이름(macOS에서는 NSStatusItem autosaveName). 바꾸지 않는다 */
const GUID = "28D843A8-797D-4EC8-A97F-AD5C5DF05FDE";
/** 메뉴 항목에 적는 제목의 최대 글자 수. 넘으면 줄이고 전체 제목은 툴팁으로 보인다 */
const TITLE_MAX = 40;

export type MenuBarActions = {
  /** 할 일을 체크했다: 화면에 알린다 */
  check(taskId: string): void;
  /** "n개 더 보기"·"빠른 추가…": 창을 보이고 화면에 열 곳을 알린다 */
  open(target: MenuBarOpenTarget): void;
  /** "Tasker 열기": 창을 보이고 앞으로 가져온다 */
  show(): void;
};

const graphemes = new Intl.Segmenter("ko", { granularity: "grapheme" });

/**
 * 메뉴 항목 글자. macOS 메뉴는 글자 속 &를 Windows식 단축키 표시로 보고 지운다(&&는 & 하나로 남긴다).
 * 할 일 제목은 사용자가 쓴 글자라 &를 두 번 써서 그대로 보이게 한다. 긴 제목은 글자(자소 묶음) 단위로 줄이고 …를 붙인다.
 */
function itemLabel(task: MenuBarTask): { label: string; toolTip?: string } {
  const chars = Array.from(graphemes.segment(task.title), (s) => s.segment);
  const cut = chars.length > TITLE_MAX;
  const title = cut ? `${chars.slice(0, TITLE_MAX - 1).join("")}…` : task.title;
  const label = (task.time ? `${task.time} ${title}` : title).replaceAll("&", "&&");
  return cut ? { label, toolTip: task.title } : { label };
}

/** 할 일 체크 항목 하나 */
function checkItem(task: MenuBarTask, actions: MenuBarActions): MenuItemConstructorOptions {
  return {
    type: "checkbox",
    checked: false,
    ...itemLabel(task),
    click: (item: MenuItem) => {
      // Electron이 누르기 전에 체크 표시를 켠다. 화면이 체크를 적용하면 새 내용으로 메뉴를 다시 만들지만,
      // 적용하지 않았을 때(이미 바뀐 할 일) 체크 표시만 남지 않게 되돌려 둔다
      item.checked = false;
      actions.check(task.id);
    },
  };
}

/** 할 일 구역: 묶음 머리와 할 일 체크 항목, "n개 더 보기" 또는 "오늘 할 일 없음" */
function taskItems(view: MenuBarView | null, actions: MenuBarActions): MenuItemConstructorOptions[] {
  // 화면이 아직 내용을 보내지 않았으면(불러오는 중·불러오기 실패) 할 일 구역을 두지 않는다. "오늘 할 일 없음"이 틀린 말이 되지 않게
  if (!view) return [];
  if (view.total === 0) return [{ label: "오늘 할 일 없음", enabled: false }];
  const items = view.groups.flatMap((g): MenuItemConstructorOptions[] => [
    { type: "header", label: TODAY_GROUP_LABEL[g.kind] },
    ...g.tasks.map((t) => checkItem(t, actions)),
  ]);
  if (view.more > 0) items.push({ label: `${view.more}개 더 보기`, click: () => actions.open("today") });
  return items;
}

/** 메뉴 구성(위에서부터): 할 일 구역 → 구분선, "빠른 추가…", "Tasker 열기" → 구분선, "종료" */
function template(view: MenuBarView | null, actions: MenuBarActions): MenuItemConstructorOptions[] {
  const tasks = taskItems(view, actions);
  return [
    ...tasks,
    ...(tasks.length ? [{ type: "separator" } as const] : []),
    { label: "빠른 추가…", click: () => actions.open("quickAdd") },
    { label: "Tasker 열기", click: () => actions.show() },
    { type: "separator" },
    // ⌘Q와 같은 종료 경로: before-quit을 거쳐 창이 실제로 닫히고 남은 저장을 끝낸다(ADR 0006, 티켓 06)
    { label: "종료", click: () => app.quit() },
  ];
}

export type MenuBarIcon = {
  /** 화면이 보낸 내용을 반영한다 */
  update(view: MenuBarView): void;
  /** 아이콘 옆 글자(오늘 남은 할 일 수, 0이면 빈 글자) */
  title(): string;
  /** 지금 메뉴. 확인 스킬이 메인 프로세스에서 항목을 눌러 본다(docs/design/modules.md 5장 `taskerDev`) */
  menu(): Menu;
};

/**
 * 메뉴 막대 아이콘과 메뉴를 만든다. app ready 뒤에 부른다.
 * 화면에 띄우지 않는 실행(`hasIcon: false`)은 아이콘 없이 메뉴만 만들어 둔다. 사용자의 메뉴 막대에 아이콘을 남기지 않고 메뉴 동작을 확인하기 위해서다
 */
export function createMenuBarIcon(actions: MenuBarActions, { hasIcon }: { hasIcon: boolean }): MenuBarIcon {
  const tray = hasIcon ? newTray() : null;
  let title = "";
  let menu = Menu.buildFromTemplate([]);

  const update = (view: MenuBarView | null) => {
    // 아이콘 옆 글자: 오늘 범위의 남은 할 일 수, 0이면 적지 않는다
    const count = view?.total ?? 0;
    title = count > 0 ? String(count) : "";
    // 메뉴 항목의 글자는 나중에 바꿀 수 없어 내용이 올 때마다 메뉴를 새로 만든다
    menu = Menu.buildFromTemplate(template(view, actions));
    if (!tray) return;
    // 숫자 폭을 고정해 숫자가 바뀌어도 아이콘이 흔들리지 않게 한다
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
  // 이름이 Template으로 끝나 이미 템플릿이지만, 번들러가 이름을 바꿔도 라이트·다크에 맞게 확실히 켠다
  image.setTemplateImage(true);
  return new Tray(image, GUID);
}
