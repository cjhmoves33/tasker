import { useEffect } from "react";
import type { EditAction } from "../../../shared/ipc";

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "email", "password", "number"]);

export function isTextField(el: Element | null): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  return el instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(el.type) && !el.readOnly && !el.disabled;
}

function runInRichText(editor: Element, action: EditAction): void {
  const inputType = action === "undo" ? "historyUndo" : "historyRedo";
  editor.dispatchEvent(new InputEvent("beforeinput", { inputType, bubbles: true, cancelable: true }));
}

export function useUndoRedo(undo: () => void, redo: () => void): void {
  useEffect(() => {
    const run = (action: EditAction) => {
      const focused = document.activeElement;
      const dialog =
        focused?.closest('dialog, [role="dialog"], [role="alertdialog"]') ??
        document.querySelector(':popover-open [role="dialog"]');
      const richText = focused?.closest("[data-own-undo]")?.querySelector("[contenteditable]");
      if (richText) runInRichText(richText, action);
      else if (isTextField(focused)) document.execCommand(action);
      else if (dialog && !dialog.hasAttribute("data-app-undo")) return;
      else if (action === "undo") undo();
      else redo();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (!e.metaKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      run(e.shiftKey ? "redo" : "undo");
    };
    window.addEventListener("keydown", onKeyDown);
    const stopMenu = window.tasker.onEdit(run);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      stopMenu();
    };
  }, [undo, redo]);
}
