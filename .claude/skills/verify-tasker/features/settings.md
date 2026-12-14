# 설정: 쉬는 날과 자동 실행

왼쪽 막대의 설정 단추(⌘,)로 여는 대화상자다. 쉬는 날은 공휴일 목록에 회사 휴무를 더하거나 공휴일을 빼서 남은 영업일 계산에 쓴다. 자동 실행은 macOS 로그인 항목에 앱을 넣는다. 이 대화상자 안의 ⌘Z는 앱 데이터를 실행 취소한다(`data-app-undo`).

- 명세: `docs/spec-v2.md` "쉬는 날과 남은 영업일"·"공휴일과 쉬는 날", `docs/spec-v3.md` "맥 켤 때 자동 실행", 티켓 `.scratch/v3/issues/08-launch-at-login.md`
- 코드: `src/renderer/src/views/SettingsDialog.tsx`, 도메인 `dayOff.add`·`dayOff.remove`·`daysOffYear`, `src/main/loginItem.ts`
- 개발 실행은 OS 로그인 항목을 건드리지 않고 흉내 낸다. 켰을 때 OS가 돌려줄 상태는 `--login-item`으로 정한다(`docs/design/modules.md` 5장)

## 시나리오 1: 쉬는 날을 더하고 ⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/settings/day-off-add \
  'click-label:설정 (⌘,)' 'check:getComputedStyle(document.querySelector(".astryx-dialog-header h2")).fontSize === "17px"' \
  'click-label:쉬는 날로 더할 날짜' 'type:2026-12-24' 'click-text:더하기' \
  'data:d.daysOff.added.includes("2026-12-24")' 'hover-text:12월 24일 (목)' 'shot:더한뒤' \
  'key:Meta+KeyZ' 'data:d.daysOff.added.length === 0' 'shot:되돌린뒤'
```

보여야 할 것: 대화상자 제목 "설정"은 페이지 제목과 같은 17px이고 닫기 단추와 같은 높이에 있다(#2 4번). `더한뒤.png`에서 목록 끝 쪽에 12월 24일 줄이 보인다(`hover-text`가 그 줄까지 대화상자를 스크롤한다). ⌘Z 뒤에는 그 줄이 사라진다.

## 시나리오 2: 공휴일을 쉬는 날에서 빼기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/settings/day-off-remove \
  'click-label:설정 (⌘,)' 'click-label:쉬는 날에서 빼기' \
  'data:d.daysOff.removed.includes("2026-01-01")' 'shot:뺀뒤'
```

보여야 할 것: 2026년 첫 줄(1월 1일)이 쉬는 날에서 빠진 것으로 보인다.

## 시나리오 3: 자동 실행 켜기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/settings/login-enabled --login-item=enabled \
  'click-label:설정 (⌘,)' 'click-label:맥 켤 때 자동 실행' \
  'wait-for:[...document.querySelectorAll("input")].find((i) => [...i.labels].some((l) => l.innerText.trim() === "맥 켤 때 자동 실행"))?.checked' 'shot:켠뒤'

node .claude/skills/verify-tasker/driver.mjs out/verify/settings/login-approval --login-item=requires-approval \
  'click-label:설정 (⌘,)' 'click-label:맥 켤 때 자동 실행' \
  'see:macOS의 승인이 필요합니다' 'click-text:로그인 항목 설정 열기' 'shot:승인필요'
```

보여야 할 것: `enabled`면 스위치가 켜진다. `requires-approval`이면 스위치는 꺼진 채 노란 안내("macOS의 승인이 필요합니다")와 로그인 항목 설정 열기 단추가 보인다. 그 단추는 숨긴 실행에서 시스템 설정을 열지 않고 `run.log`에 `[login-items-settings]`만 남긴다.

## 시나리오 4: 설정을 연 채 바깥에서 자동 실행이 바뀌면 반영된다

사용자가 설정을 열어 둔 채 시스템 설정에서 로그인 항목을 켜거나 끄고 돌아오는 경우다. 설정 화면은 창에 포커스가 올 때 OS 상태를 다시 읽는다. 메인 프로세스의 자동 실행 흉내(`taskerDev.loginItem`)로 바깥 변경을 만들고 포커스 이벤트를 보낸다(#11, #28).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/settings/login-outside \
  'click-label:설정 (⌘,)' 'wait-for:!!document.querySelector("dialog[open]")' 'wait:500' \
  'check:![...document.querySelectorAll("input")].find((i) => [...i.labels].some((l) => l.innerText.trim() === "맥 켤 때 자동 실행"))?.checked' \
  'main:taskerDev.loginItem.set(true) === "enabled"' 'eval:window.dispatchEvent(new Event("focus"))' \
  'wait-for:[...document.querySelectorAll("input")].find((i) => [...i.labels].some((l) => l.innerText.trim() === "맥 켤 때 자동 실행"))?.checked' 'wait:300' 'shot:바깥에서켠뒤' \
  'main:taskerDev.loginItem.set(false) === "not-registered"' 'eval:window.dispatchEvent(new Event("focus"))' \
  'wait-for:![...document.querySelectorAll("input")].find((i) => [...i.labels].some((l) => l.innerText.trim() === "맥 켤 때 자동 실행"))?.checked' 'shot:바깥에서끈뒤'
```

보여야 할 것: 설정을 닫지 않았는데도 `바깥에서켠뒤.png`에서 스위치가 켜져 있고, `바깥에서끈뒤.png`에서 꺼져 있다. 거짓 실패 안내는 뜨지 않는다.

## 함정

- 설정을 열자마자 자동 실행 스위치는 OS 상태를 읽는 동안 잠깐 꺼져 있다. 드라이버는 켜질 때까지 기다렸다가 누른다.
- 쉬는 날 목록은 보이는 해(기본은 올해)만 보인다. 다른 해의 날짜를 더하면 목록에서 바로 보이지 않는다.
