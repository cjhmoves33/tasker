import { useEffect, useEffectEvent, useRef } from "react";
import { type Data, type ISODate, menuBar } from "../../../shared/domain";
import type { MenuBarOpenTarget } from "../../../shared/ipc";
import { KOREAN_HOLIDAYS } from "./holidays";

type Handlers = {
  /** 메뉴에서 체크한 할 일 */
  onCheck(taskId: string): void;
  /** "n개 더 보기"·"빠른 추가…": main이 창을 이미 보였다 */
  onOpen(target: MenuBarOpenTarget): void;
};

export function useMenuBar(data: Data | null, today: ISODate, handlers: Handlers): void {
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const view = menuBar(data, today, KOREAN_HOLIDAYS);
    const json = JSON.stringify(view);
    if (json === sent.current) return;
    sent.current = json;
    window.tasker.sendMenuBar(view);
  }, [data, today]);

  const check = useEffectEvent((taskId: string) => handlers.onCheck(taskId));
  const open = useEffectEvent((target: MenuBarOpenTarget) => handlers.onOpen(target));
  useEffect(() => window.tasker.onMenuBarCheck((taskId) => check(taskId)), []);
  useEffect(() => window.tasker.onMenuBarOpen((target) => open(target)), []);
}
