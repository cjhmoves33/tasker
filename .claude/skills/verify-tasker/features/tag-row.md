# 사이드바 태그 줄의 개수와 메뉴(…)

사이드바의 태그 줄은 쉬는 동안 끝에 개수를 보인다. 마우스를 올리거나, 키보드 포커스가 줄 안에 있거나, 메뉴가 열려 있으면 개수 자리에 메뉴(…) 버튼만 보인다. 마우스로 누른 포커스는 세지 않으므로, 누른 뒤 포인터가 줄을 떠나면 개수로 돌아온다. 개수와 버튼이 함께 보이는 때는 없다.

- 명세: `docs/spec-v3.md`, 티켓 `.scratch/v3/issues/03-small-fixes.md`
- 코드: `src/renderer/src/views/Sidebar.tsx`의 `TagRow`, `useHoverOrKeyboardFocusWithin`
- 고친 결함: 71ce70f. 마우스로 누른 뒤 포인터가 떠나도 "…"가 남았다. 71ce70f 이전의 `Sidebar.tsx`로 되돌리면 시나리오 1의 7번째 단계가 실패한다(2026-12-13 확인)

## 시나리오 1: 올리고, 누르고, 떠나기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/tag-row/hover-click-leave \
  'hover-text:회의' 'check:!!document.querySelector("[aria-label$=\"태그 메뉴\"]")' 'shot:올림' \
  'click-text:회의' 'move-by:700,0' 'wait:200' \
  'check:!document.querySelector("[aria-label$=\"태그 메뉴\"]")' 'shot:떠난뒤'
```

보여야 할 것: `올림.png`에서 "회의" 줄 끝에 개수 대신 … 버튼이 있고, `떠난뒤.png`에서는 "회의" 범위가 열린 채 줄 끝이 개수(3)로 돌아와 있다.

## 시나리오 2: 키보드 포커스

"회의"를 마우스로 누른 뒤 Shift+Tab으로 위 줄("대기 중")에 키보드 포커스를 옮긴다. 그 줄에 … 버튼이 생기고, 다음 Tab이 그 버튼에 닿는다. 마우스로 누른 "회의" 줄은 개수로 돌아와 있다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/tag-row/keyboard \
  'click-text:회의' 'move-by:700,0' 'key:Shift+Tab' 'key:Tab' \
  'check:document.activeElement?.getAttribute("aria-label")?.includes("대기 중") && document.activeElement.getAttribute("aria-label").endsWith("태그 메뉴")' \
  'check:![...document.querySelectorAll("[aria-label$=\"태그 메뉴\"]")].some((b) => b.getAttribute("aria-label").includes("회의"))' 'shot:포커스'
```

보여야 할 것: `포커스.png`에서 "대기 중" 줄 끝에 포커스 고리가 있는 … 버튼과 그 이름표가 보이고, "회의" 줄은 선택된 채 개수(3)를 보인다.

## 함정

- `hover-text:회의`는 글자가 정확히 "회의"인 요소를 고른다. 할 일 줄의 "#회의"나 "리뷰 회의"는 고르지 않는다.
