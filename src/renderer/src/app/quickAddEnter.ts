// 빠른 추가의 Enter 한 번 = 추가 한 번(2026-12-11 사람 확인 뒤 사용자 결정, 카카오톡·Slack처럼).
// 마지막 글자를 조합하는 중에 Enter를 누르면 그 글자까지 확정된 입력칸 글자로 딱 한 번 추가한다.
//
// 브라우저·입력기마다 Enter 한 번에 오는 이벤트의 순서와 횟수가 다르다.
//   ① keydown(Enter, 조합 중: isComposing·keyCode 229) → compositionend → keydown(Enter, 13)   macOS Chromium에서 알려진 순서
//   ② compositionend → keydown(Enter, 13)
//   ③ keydown(Enter, 조합 중) → compositionend                                             뒤따르는 keydown이 없음
//   ④ 조합 없는 keydown(Enter, 13)
// 그래서 한곳에서 판정한다. 조합 중의 Enter는 "추가할 것"만 표시하고, compositionend에서 확정된 글자로 추가한다.
// 그 바로 다음 이벤트가 Enter keydown이면 같은 Enter가 한 번 더 온 것이라 버린다. 다른 이벤트가 먼저 오면 버리지 않는다
// (③처럼 따라오는 keydown이 없을 때 다음에 누를 Enter를 먹지 않게).
// 조합 중인지는 compositionstart·compositionend로 직접 센다. 예전 Safari처럼 조합 중 keydown에 isComposing이 빠져 있어도 맞고,
// compositionend 뒤에 keyCode 229로 오는 Enter(Safari)는 조합이 끝난 것으로 보고 바로 추가한다.

/**
 * 빠른 추가 입력칸에 온 이벤트. 화면이 DOM 이벤트를 이 모양으로 넘긴다. `input`은 글자가 바뀜(onChange), `blur`는 입력칸에서 나감.
 * keydown의 `value`는 그 순간 입력칸 글자다. `keyCode`는 받은 그대로 두기만 하고 판정에는 쓰지 않는다(조합 여부는 위처럼 직접 센다)
 */
export type QuickAddInputEvent =
  | { type: "compositionstart" }
  | { type: "compositionend"; value: string }
  | { type: "keydown"; key: string; code?: string; keyCode?: number; isComposing?: boolean; value: string }
  | { type: "input" }
  | { type: "blur" };

/** Enter 키인가. 조합 중에는 key가 'Process'로 오는 브라우저가 있어 눌린 자리(code)도 본다 */
const isEnterKey = (e: { key: string; code?: string }) =>
  e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter";

/** 비었거나 공백뿐이면 추가할 것이 없다 */
const addable = (value: string) => (value.trim() ? value : null);

/** 입력칸 하나의 이벤트를 차례로 받아, 이 이벤트에서 추가할 글자(입력칸의 그 순간 글자)를 돌려준다. 추가하지 않으면 null */
export function createQuickAddEnter(): (event: QuickAddInputEvent) => string | null {
  let isComposing = false;
  // 조합 중 Enter를 봤다: compositionend에서 추가한다
  let waitsForCommit = false;
  // 방금 compositionend에서 추가했다: 바로 다음 이벤트가 Enter keydown이면 같은 Enter다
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
