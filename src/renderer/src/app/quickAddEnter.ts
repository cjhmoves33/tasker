export type QuickAddInputEvent =
  | { type: "compositionstart" }
  | { type: "compositionend"; value: string }
  | { type: "keydown"; key: string; code?: string; isComposing?: boolean; value: string }
  | { type: "input" }
  | { type: "blur" };

const isEnterKey = (e: { key: string; code?: string }) =>
  e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter";

type TextToAdd = string;

const addable = (value: string): TextToAdd | null => (value.trim() ? value : null);

export function createQuickAddEnter(): (event: QuickAddInputEvent) => TextToAdd | null {
  let isComposing = false;
  let waitsForCommit = false;
  let swallowsEnter = false;
  return (event) => {
    const swallows = swallowsEnter;
    swallowsEnter = false;
    switch (event.type) {
      case "compositionstart":
        isComposing = true;
        return null;
      case "compositionend":
        isComposing = false;
        if (!waitsForCommit) return null;
        waitsForCommit = false;
        swallowsEnter = true;
        return addable(event.value);
      case "keydown":
        if (!isEnterKey(event) || swallows) return null;
        if (isComposing || event.isComposing) {
          waitsForCommit = true;
          return null;
        }
        return addable(event.value);
      case "input":
      case "blur":
        return null;
    }
  };
}
