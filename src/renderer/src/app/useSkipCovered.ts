import { type FocusEvent, useEffect, useRef } from "react";

const TABBABLE = "a[href], button, input, select, textarea, [contenteditable=true], [tabindex]";

const isTabbable = (el: HTMLElement) =>
  el.tabIndex >= 0 &&
  !el.matches(":disabled") &&
  !el.closest("[inert]") &&
  el.checkVisibility({ visibilityProperty: true });

export function useSkipCovered(): (e: FocusEvent<HTMLElement>) => void {
  const tabStep = useRef<1 | -1 | null>(null);
  useEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    const onKeyDown = (e: KeyboardEvent) => {
      tabStep.current = e.key === "Tab" ? (e.shiftKey ? -1 : 1) : null;
    };
    window.addEventListener("keydown", onKeyDown, options);
    window.addEventListener("pointerdown", () => (tabStep.current = null), options);
    return () => listening.abort();
  }, []);

  return ({ currentTarget: center, target }) => {
    const step = tabStep.current;
    if (step === null) return;
    const end = center.getBoundingClientRect().right;
    const isCovered = (el: HTMLElement) =>
      center.contains(el) && !el.closest(":popover-open") && el.getBoundingClientRect().left >= end;
    if (!isCovered(target)) return;
    const stops = [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter(isTabbable);
    let next = stops.indexOf(target) + step;
    while (next in stops && isCovered(stops[next])) next += step;
    if (next in stops) stops[next].focus();
  };
}
