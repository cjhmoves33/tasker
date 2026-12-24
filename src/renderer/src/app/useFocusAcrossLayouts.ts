import { useEffect, useRef } from "react";

export const sameSpot = (el: HTMLElement) => {
  if (el.isConnected) return el;
  const label = el.getAttribute("aria-label");
  return label === null ? null : document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label)}"]`);
};

const isNothingFocused = () => document.activeElement === document.body;
const isTakenByLayout = (el: HTMLElement) => !el.isConnected || el.closest("[inert]") !== null;

export function useFocusAcrossLayouts(layout: string): void {
  const held = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    const hold = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement) held.current = e.target;
    };
    const letGoIfLeft = () => {
      if (isNothingFocused() && held.current && !isTakenByLayout(held.current)) held.current = null;
    };
    const letGoIfElsewhere = () => {
      if (isNothingFocused()) held.current = null;
    };
    window.addEventListener("focusin", hold, options);
    window.addEventListener("focusout", () => queueMicrotask(letGoIfLeft), options);
    window.addEventListener("pointerdown", letGoIfElsewhere, options);
    return () => listening.abort();
  }, []);

  useEffect(() => {
    if (isNothingFocused() && held.current) sameSpot(held.current)?.focus();
  }, [layout]);
}
