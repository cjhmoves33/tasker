export function leaveFocusedField(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}
