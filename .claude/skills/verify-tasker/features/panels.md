# 사이드바와 창 폭

창이 좁으면 가운데 칸이 최소 폭을 지키도록 사이드바를 숨긴다. 사용자가 숨긴 사이드바는 기억하고, 좁아서 숨긴 것은 기억하지 않는다. 좁은 창에서 사용자가 다시 연 사이드바는 바로 다시 숨기지 않는다.

- 명세: `docs/spec-v2.md` "범위와 사이드바", `src/renderer/src/app/panelLayout.ts`의 주석
- 코드: `src/renderer/src/app/usePanels.ts`(`fitPanels`, 다시 연 사이드바 기억), `panelLayout.ts`
- 왼쪽 막대의 단추 이름이 사이드바가 보이면 "사이드바 숨기기", 숨었으면 "사이드바 보이기"다. 시나리오는 이 이름으로 상태를 본다

## 시나리오 1: 좁은 창에서 상세 패널을 열면 사이드바를 숨기고, 다시 열면 그대로 둔다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/narrow-detail \
  'viewport:960,600' 'check:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' 'shot:좁은창' \
  'click-text:스탠드업' 'wait-for:!!document.querySelector("[aria-label=\"사이드바 보이기\"]")' 'shot:상세열림' \
  'click-label:사이드바 보이기' 'wait:300' \
  'check:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' \
  'check:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름")' 'shot:다시연뒤'
```

보여야 할 것: 960px 창에서 상세 패널이 열리면 사이드바가 사라지고, "사이드바 보이기"를 누르면 상세 패널이 열린 채 사이드바가 돌아온다.

## 시나리오 2: 넓은 창에서는 상세 패널을 열어도 사이드바를 둔다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/wide-detail \
  'click-text:스탠드업' 'wait:300' 'check:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' 'shot:상세열림' \
  'click-label:사이드바 숨기기' 'wait-for:!!document.querySelector("[aria-label=\"사이드바 보이기\"]")' 'shot:숨긴뒤'
```

보여야 할 것: 1320px 창에서는 사이드바와 상세 패널이 함께 보이고, 숨기기를 누르면 사이드바만 사라진다.

## 시나리오 3: 다시 넓어지면 "다시 연 사이드바"를 잊는다

좁은 창에서 다시 연 사이드바는 창이 넓어지면 잊는다. 그 뒤 다시 좁아지면 또 숨긴다. 이 규칙(`usePanels`의 `isSidebarKept`)을 빼면 마지막 `wait-for`가 실패한다(2026-12-13 확인).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/widen-forgets \
  'viewport:960,600' 'click-text:스탠드업' 'wait-for:!!document.querySelector("[aria-label=\"사이드바 보이기\"]")' \
  'click-label:사이드바 보이기' 'wait-for:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' \
  'viewport:1320,828' 'viewport:960,600' \
  'wait-for:!!document.querySelector("[aria-label=\"사이드바 보이기\"]")' 'shot:다시좁힌뒤'
```

보여야 할 것: `다시좁힌뒤.png`에서 상세 패널이 열린 채 사이드바가 다시 숨어 있다.

## 시나리오 4: 숨겼다 다시 보인 사이드바는 끌어서 바꾼 폭을 기억한다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/width-memory \
  'hover:[aria-label="사이드바 폭 조절"]' 'drag:60,0' \
  'check:document.querySelector("[aria-label=\"사이드바 폭 조절\"]").getAttribute("aria-valuenow") === "332"' \
  'click-label:사이드바 숨기기' 'click-label:사이드바 보이기' \
  'wait-for:document.querySelector("[aria-label=\"사이드바 폭 조절\"]")?.getAttribute("aria-valuenow") === "332"' 'shot:다시보인뒤'
```

보여야 할 것: 기본 폭 272에서 60을 늘린 332가 숨겼다 다시 보인 뒤에도 그대로다.

## 시나리오 5: ⌘L은 체크리스트 첫 줄로 포커스를 옮긴다

입력칸 밖에서 ⌘L을 누르면 다른 뷰에 있어도 체크리스트로 가서 첫 줄에 키보드 포커스를 둔다. 입력칸 안에서는 포커스를 옮기지 않는다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/focus-list --state='{"view":"calendar"}' \
  'see:2026년 12월' 'key:Meta+KeyL' \
  'wait-for:document.activeElement?.closest("li")?.innerText.includes("주문 목록 필터 QA") && document.activeElement.matches(":focus-visible")' \
  'shot:포커스' 'click-label:할 일 추가' 'key:Meta+KeyL' 'wait:300' \
  'check:document.activeElement?.placeholder?.startsWith("할 일 추가")'
```

보여야 할 것: `포커스.png`에서 오늘 범위의 첫 줄 "주문 목록 필터 QA"에 포커스 고리가 있다.

## 함정

- `viewport:`는 화면의 폭을 흉내 낼 뿐 창 크기를 바꾸지 않는다. 최소 창 크기(960×600)보다 작게 두지 않는다.
- 사용자가 숨긴 사이드바를 다시 켠 앱이 기억하는지는 드라이버로 볼 수 없다(시나리오마다 데이터 폴더를 새로 만든다).
