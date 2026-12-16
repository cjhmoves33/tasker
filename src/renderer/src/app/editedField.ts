import { useEffect, useEffectEvent } from "react";

const savers = new Set<() => void>();

export function useSaveWithoutLeaving(saveIfEditing: () => void): void {
  const save = useEffectEvent(saveIfEditing);
  useEffect(() => {
    const saver = () => save();
    savers.add(saver);
    return () => {
      savers.delete(saver);
    };
  }, []);
}

export function saveEditedField(): void {
  for (const save of savers) save();
}
