import { useEffect } from "react";
import type { EditAction } from "../../../shared/ipc";

/** 글자를 고칠 수 있는 입력칸. 체크박스나 읽기 전용 칸은 아니다. */
const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "email", "password", "number"]);

function isTextField(el: Element | null): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type) && !el.readOnly && !el.disabled;
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * ⌘Z·⇧⌘Z와 메뉴 막대 "편집"의 실행 취소·다시 실행(docs/spec-v2.md 휴지통·실행 취소의 화면 동작).
 * 입력칸에 포커스가 있으면 그 칸의 글자만 실행 취소·다시 실행하고, 아니면 앱 데이터를 실행 취소·다시 실행한다.
 * 확인창 같은 대화상자에 포커스가 있으면 앱 데이터는 건드리지 않는다. 열린 확인창 뒤에서 데이터가 바뀌지 않게 하기 위해서다.
 * 설정 화면처럼 바꾼 것이 그 대화상자에 바로 보이는 곳(data-app-undo)은 예외로, 앱 데이터를 실행 취소·다시 실행한다.
 */
export function useUndoRedo(undo: () => void, redo: () => void): void {
  useEffect(() => {
    const run = (action: EditAction) => {
      const focused = document.activeElement;
      const dialog = focused?.closest('dialog, [role="dialog"], [role="alertdialog"]');
      // 글자 쪽은 메뉴의 기본 역할(role: 'undo')과 같은 브라우저 편집 명령이다.
      if (isTextField(focused)) document.execCommand(action);
      else if (dialog && !dialog.hasAttribute("data-app-undo")) return;
      else if (action === "undo") undo();
      else redo();
    };
    // 키보드는 메뉴 단축키보다 화면이 먼저 받는다. 여기서 처리(preventDefault)하면 메뉴 단축키는 불리지 않는다.
    // 메뉴로만 받아도 동작은 같지만, 화면에서 받으면 확인 스킬의 `key:` 단계로 이 길을 확인할 수 있다.
    // 다른 곳이 이미 처리한 키, 한글 조합 중인 키, z로 읽히지 않는 키(다른 자판)는 그대로 두어 메뉴 단축키가 받게 한다.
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
