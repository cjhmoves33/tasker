import { useEffect, useState } from "react";

export function useAfterPress<T extends string | null | undefined>(value: T): T {
  const [isPressed, setIsPressed] = useState(false);
  const [shown, setShown] = useState(value);
  if (!isPressed && shown !== value) setShown(value);
  useEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    const onRelease = () => setIsPressed(false);
    window.addEventListener("pointerdown", () => setIsPressed(true), options);
    window.addEventListener("pointerup", onRelease, options);
    window.addEventListener("pointercancel", onRelease, options);
    return () => listening.abort();
  }, []);

  return isPressed ? shown : value;
}
