# 창 닫기와 끄기

창을 닫으면(빨간 단추, ⌘W, 파일 > 윈도우 닫기) 앱을 끝내지 않고 창을 숨긴다. Dock 아이콘을 누르거나 Spotlight·Finder로 다시 실행하면(`activate`) 숨긴 그 창이 그대로 돌아온다. 화면이 살아 있으므로 범위·상세 패널·입력 중이던 글자·실행 취소 이력이 그대로다. 끌 때(⌘Q, 메뉴 막대 아이콘 메뉴의 "종료", 로그아웃)는 창이 실제로 닫히며 화면이 남은 저장을 끝낸다.

- 명세: `docs/spec-v3.md` "창을 닫으면 숨기기", 티켓 `.scratch/v3/issues/06-close-window-hides.md`, ADR 0006
- 코드: `src/main/index.ts`의 `hideInsteadOfClosing`·`activate`·`before-quit`, `src/renderer/src/app/useTasker.ts`의 `beforeunload` 저장
- 숨긴 실행의 창은 처음부터 보이지 않으므로 "보인다"는 보지 못한다. 대신 메인 프로세스에서 닫기와 `activate`를 보내 창이 없어지지 않고 하나뿐인지, 화면이 다시 불러오지 않고 그대로인지 본다. 실제 Dock·Spotlight, 전체 화면에서 닫기, 로그아웃·시스템 종료는 사람이 설치본에서 본다(#7)

## 시나리오 1: 닫았다가 다시 열면 같은 화면, 숨긴 채 설정

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/window/close-activate \
  'click-text:다음 7일' 'click-text:QA 대응' \
  'wait-for:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름" && i.value === "QA 대응")' \
  'eval:window.alive = true' \
  'main:(() => { const { BrowserWindow } = require("electron"); const w = BrowserWindow.getAllWindows()[0]; w.close(); return !w.isDestroyed() && BrowserWindow.getAllWindows().length === 1 })()' \
  'main:(() => { const { app, BrowserWindow } = require("electron"); app.emit("activate"); return BrowserWindow.getAllWindows().length === 1 })()' \
  'check:window.alive === true && [...document.querySelectorAll("h3")].some((h) => h.textContent === "다음 7일") && [...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름" && i.value === "QA 대응")' \
  'shot:다시연뒤' \
  'menu:설정…' 'wait-for:document.querySelector("dialog[open]")?.innerText.includes("쉬는 날")' 'wait:800' 'shot:숨긴채설정'
```

보여야 할 것: 닫아도 창이 없어지지 않고, `activate` 뒤에도 창은 하나이며 화면은 다시 불러오지 않았다(`window.alive`가 남아 있다). `다시연뒤.png`는 다음 7일 범위에 "QA 대응" 상세 패널이 열린 그대로다. `숨긴채설정.png`에 설정 대화상자가 떠 있다.

## 시나리오 2: 바꾼 직후 끄면 저장된다

체크하자마자 메뉴 막대 아이콘 메뉴의 "종료"로 끈다(⌘Q와 같은 길, `before-quit`). 화면은 300ms씩 묶어 저장하므로 아직 저장하지 않은 체크다. 창이 실제로 닫히며 화면이 남은 저장을 끝낸다(`beforeunload`). 다시 켜면 읽을 `data.json`에 체크가 들어 있어야 한다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/window/quit-save \
  'see:밀린 할 일' 'click-label:리뷰 회의 완료' 'menu-bar:종료' 'wait-exit' \
  'data:d.tasks.find((t) => t.title === "리뷰 회의").completedAt !== null'
```

보여야 할 것: 앱이 종료 코드 0으로 끝나고, 끝난 뒤의 `data.json`에서 "리뷰 회의"가 완료되어 있다. `useTasker.ts`의 `beforeunload` 저장을 빼고 빌드하면 마지막 `data:`가 실패한다(2026-12-13 확인).

## 함정

- `wait-exit` 뒤에는 화면이 없으므로 `data:`만 쓸 수 있다. `data:`는 앱이 끝났으면 저장 파일을 드라이버에서 읽는다.
- ⌘Q는 앱 메뉴의 단축키라 `key:`로 부를 수 없고, 앱 메뉴의 "Tasker 종료"는 `role` 항목이라 `menu:`로 눌러도 동작하지 않는다. 같은 종료 길인 메뉴 막대 아이콘 메뉴의 "종료"를 쓴다.
- 창을 닫는 것은 메인 프로세스의 `close()`로 보낸다. 빨간 단추·⌘W·파일 메뉴는 모두 같은 `close` 이벤트로 온다.
