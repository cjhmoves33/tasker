import { flushSync } from "react-dom";

export function slideWidth(el: HTMLElement | null, change: () => void): Animation | null {
  const widthNow = () => `${el?.getBoundingClientRect().width ?? 0}px`;
  const from = widthNow();
  for (const running of el?.getAnimations() ?? []) running.cancel();
  flushSync(change);
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const theme = getComputedStyle(el);
  return el.animate([{ width: from }, { width: widthNow() }], {
    duration: Number.parseFloat(theme.getPropertyValue("--duration-medium-min")),
    easing: theme.getPropertyValue("--ease-move"),
  });
}
