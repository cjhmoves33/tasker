# 캘린더에서 끌어서 일정 옮기기

캘린더 뷰(FullCalendar)의 월·주·일 뷰에 업무 막대와 할 일을 그린다. 할 일을 다른 날로 끌면 예정일이 바뀌고, 업무 막대를 끌면 기간이 통째로 옮겨진다. ⌘Z 한 번에 끌기 전으로 돌아간다.

- 명세: `docs/spec-v2.md` "캘린더 주·일 뷰"·"캘린더", 조사 `docs/research/fullcalendar-week-day-drag.md`
- 코드: `src/renderer/src/views/CalendarView.tsx`, `calendar.css`, 도메인 `calendar`·`task.move`·`project.move`
- 표본: `scripts/capture/seed.json`. 1320px 창의 월 뷰에서 하루 칸은 약 104px이다

## 여정 1: 할 일을 하루 뒤로 옮기고 ⌘Z

```bash
STATE='{"view":"calendar"}' node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/task-move \
  'hover-text:스크린리더 테스트' 'mouse-down:left' 'move-by:20,0' 'move-by:84,0' 'shot:끄는중' 'mouse-up:left' \
  'data:d.tasks.find((t) => t.title === "스크린리더 테스트").scheduled === "2026-12-16"' 'shot:옮긴뒤' \
  'key:Meta+KeyZ' 'data:d.tasks.find((t) => t.title === "스크린리더 테스트").scheduled === "2026-12-15"'
```

보여야 할 것: `끄는중.png`에서 할 일이 다음 칸(12월 16일) 위에 떠 있고, `옮긴뒤.png`에서 16일 칸에 있다. ⌘Z 뒤에는 15일로 돌아간다.

## 여정 2: 업무 막대를 하루 뒤로 옮기기

```bash
STATE='{"view":"calendar"}' node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/project-move \
  'hover-text:접근성 점검' 'mouse-down:left' 'move-by:20,0' 'move-by:84,0' 'mouse-up:left' \
  'data:(p => p.start === "2026-12-15" && p.due === "2026-12-17")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:옮긴뒤'
```

보여야 할 것: "접근성 점검" 막대가 12월 15일~17일에 있다. 시작일과 마감이 함께 하루씩 옮겨진다.

## 함정

- FullCalendar는 누른 뒤 조금 움직여야 끌기로 본다. 그래서 `move-by:20,0`으로 먼저 끌기를 시작하고 나머지를 옮긴다.
- 할 일 앞의 체크 상자를 누른 채 끌면 옮겨지지 않는다(일부러 막음). 할 일은 제목 글자를 잡는다.
- FullCalendar 7의 클래스 이름은 빌드마다 바뀌는 해시다. 날짜 칸은 `[data-date="2026-12-16"]`으로 찾는다.
