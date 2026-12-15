import { useEffect, useEffectEvent, useRef } from "react";
import { type Data, type ISODate, menuBar } from "../../../shared/domain";
import type { MenuBarOpenTarget } from "../../../shared/ipc";
import { KOREAN_HOLIDAYS } from "./holidays";
import { leaveFocusedField } from "./leaveFocusedField";

type Handlers = {
  onCheck(taskId: string): void;
  afterWindowShown(target: MenuBarOpenTarget): void;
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

  const check = useEffectEvent((taskId: string) => {
    leaveFocusedField();
    handlers.onCheck(taskId);
  });
  const open = useEffectEvent((target: MenuBarOpenTarget) => {
    leaveFocusedField();
    handlers.afterWindowShown(target);
  });
  useEffect(() => window.tasker.onMenuBarCheck((taskId) => check(taskId)), []);
  useEffect(() => window.tasker.onMenuBarOpen((target) => open(target)), []);
}
