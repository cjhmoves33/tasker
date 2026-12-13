# 캘린더에서 끌어서 일정 옮기기

캘린더 뷰(FullCalendar)의 월·주·일 뷰에 업무 막대와 할 일을 그린다. 할 일을 다른 날로 끌면 예정일이 바뀌고, 업무 막대를 끌면 기간이 통째로 옮겨진다. ⌘Z 한 번에 끌기 전으로 돌아간다.

- 명세: `docs/spec-v2.md` "캘린더 주·일 뷰"·"캘린더", 조사 `docs/research/fullcalendar-week-day-drag.md`
- 코드: `src/renderer/src/views/CalendarView.tsx`, `calendar.css`, 도메인 `calendar`·`task.move`·`project.move`
- 표본: `scripts/capture/seed.json`. 1320px 창의 월 뷰에서 하루 칸은 약 104px이다

## 여정 1: 할 일을 하루 뒤로 옮기고 ⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/task-move --state='{"view":"calendar"}' \
  'hover-text:스크린리더 테스트' 'mouse-down:left' 'move-by:20,0' 'move-by:84,0' 'shot:끄는중' 'mouse-up:left' \
  'data:d.tasks.find((t) => t.title === "스크린리더 테스트").scheduled === "2026-12-16"' 'shot:옮긴뒤' \
  'key:Meta+KeyZ' 'data:d.tasks.find((t) => t.title === "스크린리더 테스트").scheduled === "2026-12-15"'
```

보여야 할 것: `끄는중.png`에서 할 일이 다음 칸(12월 16일) 위에 떠 있고, `옮긴뒤.png`에서 16일 칸에 있다. ⌘Z 뒤에는 15일로 돌아간다.

## 여정 2: 업무 막대를 하루 뒤로 옮기기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/project-move --state='{"view":"calendar"}' \
  'hover-text:접근성 점검' 'mouse-down:left' 'move-by:20,0' 'move-by:84,0' 'mouse-up:left' \
  'data:(p => p.start === "2026-12-15" && p.due === "2026-12-17")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:옮긴뒤'
```

보여야 할 것: "접근성 점검" 막대가 12월 15일~17일에 있다. 시작일과 마감이 함께 하루씩 옮겨진다.

## 여정 3: 주 뷰에서 종일 줄의 할 일을 시간 칸에 놓기

주 뷰(12월 7일~13일)에서 시각 없는 할 일을 시간 칸에 놓으면 그 칸의 시각이 생긴다. 시간 칸 줄(`[data-time="11:00:00"]`의 마지막, 일곱 날을 가로지름)의 가운데는 목요일(12월 10일) 칸이다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/week-time-slot --state='{"view":"calendar"}' \
  'click-label:주 보기' 'shot:주뷰' 'hover-text:결제 수단 UI 수정' 'mouse-down:left' 'move-by:0,20' \
  'hover-js:[...document.querySelectorAll("[data-time=\"11:00:00\"]")].at(-1)' 'shot:끄는중' 'mouse-up:left' \
  'data:(t => t.scheduled === "2026-12-10" && t.time === "11:00")(d.tasks.find((t) => t.title === "결제 수단 UI 수정"))' 'shot:놓은뒤' \
  'key:Meta+KeyZ' 'data:(t => t.scheduled === "2026-12-09" && t.time === null)(d.tasks.find((t) => t.title === "결제 수단 UI 수정"))'
```

보여야 할 것: `주뷰.png`에서 12월 13일(일) 10시의 현재 시각 선이 빨강이 아닌 강조 색(라이트 검정)이다(#2 2번). `놓은뒤.png`에서 "결제 수단 UI 수정"이 12월 10일(목) 11:00 칸에 있고, ⌘Z 뒤에는 12월 9일 종일 줄로 돌아간다.

## 함정

- FullCalendar는 누른 뒤 조금 움직여야 끌기로 본다. 그래서 `move-by:20,0`으로 먼저 끌기를 시작하고 나머지를 옮긴다.
- 할 일 앞의 체크 상자를 누른 채 끌면 옮겨지지 않는다(일부러 막음). 할 일은 제목 글자를 잡는다.
- FullCalendar 7의 클래스 이름은 빌드마다 바뀌는 해시다. 날짜 칸은 `[data-date="2026-12-16"]`, 주·일 뷰의 시간 칸 줄은 `[data-time="11:00:00"]`으로 찾는다. 같은 시각의 첫 요소는 왼쪽 시각 글자이고 마지막 요소가 칸 줄이다.
- 이미 시각이 있는 할 일을 끌 때 30분 칸의 시작으로 맞추는 규칙(09:45 → 09:30)은 도메인 테스트(`task.move`의 `inTimeSlot`)가 지킨다. 표본에 30분에 맞지 않는 시각이 없어 여정으로는 보지 않는다.
