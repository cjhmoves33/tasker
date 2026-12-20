import { ToastViewport } from "@astryxdesign/core/Toast";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import type { ReactNode } from "react";
import { ICON_BAR, ICON_BAR_AT_BOTTOM_BELOW } from "./panelLayout";

export function ToastArea({ children }: { children: ReactNode }) {
  const isIconBarAtBottom = useMediaQuery(`(width < ${ICON_BAR_AT_BOTTOM_BELOW}px)`);
  return (
    <ToastViewport position="bottomEnd" maxVisible={1} inset={isIconBarAtBottom ? { bottom: ICON_BAR } : undefined}>
      {children}
    </ToastViewport>
  );
}
