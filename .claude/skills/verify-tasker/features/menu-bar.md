# 메뉴 막대 아이콘의 메뉴

메뉴 막대 아이콘을 누르면 오늘 범위의 할 일(10개까지)과 "n개 더 보기", "빠른 추가…", "Tasker 열기", "종료"가 있는 메뉴가 열린다. 아이콘 옆 숫자는 오늘 남은 할 일 수다. 메뉴의 내용은 화면이 도메인 질의로 계산해 보내고, 메뉴에서 한 체크와 창 열기는 화면에 알려 화면이 처리한다. 그래서 메뉴에서 한 체크도 창에서 ⌘Z로 실행 취소한다.

- 명세: `docs/spec-v3.md` "메뉴 막대 아이콘", 티켓 `.scratch/v3/issues/07-menu-bar-icon.md`, ADR 0006
- 코드: `src/main/menuBarIcon.ts`, `src/renderer/src/app/useMenuBar.ts`, 도메인 `menuBar`
- 숨긴 실행은 사용자의 메뉴 막대에 아이콘을 띄우지 않고 메뉴만 만든다. `menu-bar:<항목>`이 그 메뉴의 항목을 메인 프로세스에서 누르고, `main:taskerDev.menuBar.title()`이 아이콘 옆 숫자, `taskerDev.menuBar.menu().items`가 메뉴 항목이다(`docs/design/modules.md` 5장 `taskerDev`). 아이콘의 모양과 시스템 설정 목록은 사람이 설치본에서 본다(#8)

## 시나리오 1: 메뉴에서 체크하고 창에서 ⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/menu-bar/check-undo \
  'see:밀린 할 일' 'wait:300' 'main:taskerDev.menuBar.title() === "9"' \
  'menu-bar:스탠드업' 'data:d.tasks.find((t) => t.title === "스탠드업").completedAt !== null' 'wait:300' \
  'main:taskerDev.menuBar.title() === "8" && !taskerDev.menuBar.menu().items.some((i) => i.label.endsWith(" 스탠드업"))' \
  'check:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "스탠드업 완료" && i.checked)' 'shot:체크뒤' \
  'key:Meta+KeyZ' 'data:d.tasks.find((t) => t.title === "스탠드업").completedAt === null' 'wait:300' \
  'main:taskerDev.menuBar.title() === "9" && taskerDev.menuBar.menu().items.some((i) => i.label === "09:30 스탠드업")' 'shot:되돌린뒤'
```

보여야 할 것: 메뉴에서 "09:30 스탠드업"을 누르면 창의 그 줄이 체크되어 완료 묶음으로 가고, 메뉴에서 빠지며 숫자가 9에서 8이 된다. 창에서 ⌘Z를 누르면 `되돌린뒤.png`처럼 줄이 밀린 할 일로 돌아오고 메뉴와 숫자도 돌아온다.

## 시나리오 2: "빠른 추가…"와 "n개 더 보기"

"빠른 추가…"는 다른 범위를 보고 있어도 오늘 범위로 가서 입력칸에 바로 쓰게 한다. 오늘 할 일이 10개를 넘으면 메뉴 끝에 "n개 더 보기"가 생기고, 누르면 창이 오늘 범위를 연다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/menu-bar/quick-add-more \
  'see:밀린 할 일' 'click-text:완료 목록' 'see:12월 9일 (수) 완료' \
  'menu-bar:빠른 추가…' 'wait-for:document.activeElement?.placeholder?.startsWith("할 일 추가")' \
  'check:[...document.querySelectorAll("h3")].some((h) => h.textContent === "오늘")' \
  'type:회고 준비' 'key:Enter' 'type:보고서 검토' 'key:Enter' \
  'data:["회고 준비", "보고서 검토"].every((title) => d.tasks.some((t) => t.title === title && t.scheduled === "2026-12-13"))' 'wait:300' \
  'main:taskerDev.menuBar.title() === "11" && taskerDev.menuBar.menu().items.some((i) => i.label === "1개 더 보기")' \
  'click-text:완료 목록' 'wait-for:[...document.querySelectorAll("h3")].some((h) => h.textContent === "완료 목록")' \
  'menu-bar:1개 더 보기' 'wait-for:[...document.querySelectorAll("h3")].some((h) => h.textContent === "오늘")' 'shot:더보기뒤'
```

보여야 할 것: 할 일 둘을 더한 뒤 숫자는 11이고 메뉴에는 10개와 "1개 더 보기"가 있다. `더보기뒤.png`는 오늘 범위이고 맨 아래에 "회고 준비"·"보고서 검토"가 있다.

## 시나리오 3: 자정이 지나면 메뉴와 숫자가 바뀐다

화면의 시계를 자정 10초 전으로 두고 "내일" 할 일을 하나 넣는다. 자정이 지나 화면이 오늘을 다시 계산하면 그 할 일이 메뉴의 "오늘" 묶음에 들어가고 숫자가 하나 는다. 화면은 1분마다, 그리고 창에 포커스가 올 때 오늘을 다시 계산한다(`useTasker.ts`). 시나리오는 1분을 기다리지 않고 포커스 이벤트로 같은 계산을 부른다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/menu-bar/midnight --today=2026-12-13T23:59:50 \
  'see:밀린 할 일' 'click-label:할 일 추가' 'type:내일 회고 준비' 'key:Enter' \
  'data:d.tasks.some((t) => t.title === "회고 준비" && t.scheduled === "2026-12-14")' 'wait:300' \
  'main:taskerDev.menuBar.title() === "9" && !taskerDev.menuBar.menu().items.some((i) => i.label === "회고 준비")' \
  'wait-for:new Date().getDate() === 14' 'eval:window.dispatchEvent(new Event("focus"))' 'wait:300' \
  'main:taskerDev.menuBar.title() === "10" && taskerDev.menuBar.menu().items.some((i) => i.label === "회고 준비")'
```

보여야 할 것: 자정 전에는 숫자 9이고 "회고 준비"가 메뉴에 없다. 자정이 지난 뒤에는 숫자 10이고 메뉴 끝에 "오늘" 묶음과 "회고 준비"가 있다.

## 함정

- 할 일 항목의 이름은 시각이 앞에 붙는다("09:30 스탠드업"). `menu-bar:스탠드업`은 글자가 같거나 " 스탠드업"으로 끝나는 항목을 누른다.
- 메뉴 내용은 화면이 데이터를 바꾼 뒤 보낸다. `data:`로 저장을 기다린 뒤에도 `wait:300`을 두고 `main:`으로 메뉴를 본다.
- 시나리오 3의 `--today`는 화면 시계만 바꾼다. 자정까지 남은 10초가 `wait-for`의 10초 안에 들도록 앞 단계를 짧게 둔다.
