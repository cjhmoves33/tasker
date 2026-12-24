import { useCallback, useEffect, useRef } from "react";

export function useAfterPress(): (act: () => void) => void {
  const isPressed = useRef(false);
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    const onRelease = () => {
      isPressed.current = false;
      waiting.current?.();
      waiting.current = null;
    };
    window.addEventListener("pointerdown", () => (isPressed.current = true), options);
    window.addEventListener("pointerup", onRelease, options);
    window.addEventListener("pointercancel", onRelease, options);
    return () => listening.abort();
  }, []);

  return useCallback((act) => {
    if (isPressed.current) waiting.current = act;
    else act();
  }, []);
}
