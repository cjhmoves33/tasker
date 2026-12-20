import { isTextField } from "./textField";

export function leaveFocusedText(): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && (focused.isContentEditable || isTextField(focused))) focused.blur();
}

export function leaveFocusedField(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}
