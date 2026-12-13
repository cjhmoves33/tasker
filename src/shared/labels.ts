import type { MenuBarGroup } from "./domain";

/** 오늘 범위의 두 묶음 이름 */
export const TODAY_GROUP_LABEL: Record<MenuBarGroup["kind"], string> = { slipped: "밀린 할 일", scheduled: "오늘" };
