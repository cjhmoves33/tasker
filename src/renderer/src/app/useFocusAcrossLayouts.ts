import { useEffect, useRef } from "react";

const sameSpot = (el: HTMLElement) => {
  if (el.isConnected) return el;
  const label = el.getAttribute("aria-label");
  return label === null ? null : document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label)}"]`);
};

export function useFocusAcrossLayouts(layout: string): void {
  const lastFocused = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    const remember = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement) lastFocused.current = e.target;
    };
    window.addEventListener("pointerdown", () => (lastFocused.current = null), options);
    window.addEventListener("focusin", remember, options);
    return () => listening.abort();
  }, []);

  useEffect(() => {
    if (document.activeElement === document.body && lastFocused.current) sameSpot(lastFocused.current)?.focus();
  }, [layout]);
}
