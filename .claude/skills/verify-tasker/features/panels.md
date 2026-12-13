# 사이드바와 창 폭

창이 좁으면 가운데 칸이 최소 폭을 지키도록 사이드바를 숨긴다. 사용자가 숨긴 사이드바는 기억하고, 좁아서 숨긴 것은 기억하지 않는다. 좁은 창에서 사용자가 다시 연 사이드바는 바로 다시 숨기지 않는다.

- 명세: `docs/spec-v2.md` "범위와 사이드바", `src/renderer/src/app/panelLayout.ts`의 주석
- 코드: `src/renderer/src/app/usePanels.ts`(`fitPanels`, 다시 연 사이드바 기억), `panelLayout.ts`
- 왼쪽 막대의 단추 이름이 사이드바가 보이면 "사이드바 숨기기", 숨었으면 "사이드바 보이기"다. 여정은 이 이름으로 상태를 본다

## 여정 1: 좁은 창에서 상세 패널을 열면 사이드바를 숨기고, 다시 열면 그대로 둔다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/narrow-detail \
  'viewport:960,600' 'check:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' 'shot:좁은창' \
  'click-text:스탠드업' 'wait-for:!!document.querySelector("[aria-label=\"사이드바 보이기\"]")' 'shot:상세열림' \
  'click-label:사이드바 보이기' 'wait:300' \
  'check:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' \
  'check:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름")' 'shot:다시연뒤'
```

보여야 할 것: 960px 창에서 상세 패널이 열리면 사이드바가 사라지고, "사이드바 보이기"를 누르면 상세 패널이 열린 채 사이드바가 돌아온다.

## 여정 2: 넓은 창에서는 상세 패널을 열어도 사이드바를 둔다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/panels/wide-detail \
  'click-text:스탠드업' 'wait:300' 'check:!!document.querySelector("[aria-label=\"사이드바 숨기기\"]")' 'shot:상세열림' \
  'click-label:사이드바 숨기기' 'wait-for:!!document.querySelector("[aria-label=\"사이드바 보이기\"]")' 'shot:숨긴뒤'
```

보여야 할 것: 1320px 창에서는 사이드바와 상세 패널이 함께 보이고, 숨기기를 누르면 사이드바만 사라진다.

## 함정

- `viewport:`는 화면의 폭을 흉내 낼 뿐 창 크기를 바꾸지 않는다. 최소 창 크기(960×600)보다 작게 두지 않는다.
- 사용자가 숨긴 사이드바를 다시 켠 앱이 기억하는지는 드라이버로 볼 수 없다(여정마다 데이터 폴더를 새로 만든다).
