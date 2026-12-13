import type { MenuBarGroup } from "./domain";

/**
 * 오늘 범위의 두 묶음 이름. 체크리스트 뷰의 묶음 제목(화면 format.ts groupTitle)과
 * 메뉴 막대 아이콘의 묶음 머리(main menuBarIcon.ts)가 함께 쓴다
 */
export const TODAY_GROUP_LABEL: Record<MenuBarGroup["kind"], string> = { slipped: "밀린 할 일", scheduled: "오늘" };
