# 캘린더에서 끌어서 일정 옮기기

캘린더 뷰(FullCalendar)의 월·주·일 뷰에 업무 막대와 할 일을 그린다. 할 일을 다른 날로 끌면 예정일이 바뀌고, 업무 막대를 끌면 기간이 통째로 옮겨진다. ⌘Z 한 번에 끌기 전으로 돌아간다.

- 명세: `docs/spec-v2.md` "캘린더 주·일 뷰"·"캘린더", 조사 `docs/research/fullcalendar-week-day-drag.md`
- 코드: `src/renderer/src/views/CalendarView.tsx`, `calendar.css`, 도메인 `calendar`·`task.move`·`project.move`
- 표본: `scripts/capture/seed.json`. 1320px 창의 월 뷰에서 하루 칸은 약 104px이다. "+n개 더보기"는 `scripts/capture/seed-calendar-more.json`

## 시나리오 1: 할 일을 하루 뒤로 옮기고 ⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/task-move --state='{"view":"calendar"}' \
  'hover-text:스크린리더 테스트' 'mouse-down' 'move-by:20,0' 'move-by:84,0' 'shot:끄는중' 'mouse-up' \
  'data:d.tasks.find((t) => t.title === "스크린리더 테스트").scheduled === "2026-12-16"' 'shot:옮긴뒤' \
  'key:Meta+KeyZ' 'data:d.tasks.find((t) => t.title === "스크린리더 테스트").scheduled === "2026-12-15"'
```

보여야 할 것: `끄는중.png`에서 할 일이 다음 칸(12월 16일) 위에 떠 있고, `옮긴뒤.png`에서 16일 칸에 있다. ⌘Z 뒤에는 15일로 돌아간다.

## 시나리오 2: 업무 막대를 하루 뒤로 옮기기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/project-move --state='{"view":"calendar"}' \
  'hover-text:접근성 점검' 'mouse-down' 'move-by:20,0' 'move-by:84,0' 'mouse-up' \
  'data:(p => p.start === "2026-12-15" && p.due === "2026-12-17")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:옮긴뒤'
```

보여야 할 것: "접근성 점검" 막대가 12월 15일~17일에 있다. 시작일과 마감이 함께 하루씩 옮겨진다.

## 시나리오 3: 주 뷰에서 종일 줄의 할 일을 시간 칸에 놓기

주 뷰(12월 7일~13일)에서 시각 없는 할 일을 시간 칸에 놓으면 그 칸의 시각이 생긴다. 시간 칸 줄(`[data-time="11:00:00"]`의 마지막, 일곱 날을 가로지름)의 가운데는 목요일(12월 10일) 칸이다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/week-time-slot --state='{"view":"calendar"}' \
  'click-label:주' 'shot:주뷰' 'hover-text:결제 수단 UI 수정' 'mouse-down' 'move-by:0,20' \
  'hover-js:[...document.querySelectorAll("[data-time=\"11:00:00\"]")].at(-1)' 'shot:끄는중' 'mouse-up' \
  'data:(t => t.scheduled === "2026-12-10" && t.time === "11:00")(d.tasks.find((t) => t.title === "결제 수단 UI 수정"))' 'shot:놓은뒤' \
  'key:Meta+KeyZ' 'data:(t => t.scheduled === "2026-12-09" && t.time === null)(d.tasks.find((t) => t.title === "결제 수단 UI 수정"))'
```

보여야 할 것: `주뷰.png`에서 12월 13일(일) 10시의 현재 시각 선이 빨강이 아닌 강조 색(라이트 검정)이다(#2 2번). `놓은뒤.png`에서 "결제 수단 UI 수정"이 12월 10일(목) 11:00 칸에 있고, ⌘Z 뒤에는 12월 9일 종일 줄로 돌아간다.

## 시나리오 4: 머리글로 보기 바꾸기·앞뒤로 가기·오늘로 돌아오기, 업무 막대 툴팁

머리글은 FullCalendar 도구 막대가 아니라 Astryx다(#18). 제목은 `h3`, [월|주|일]은 세그먼트 컨트롤, [‹][›]의 이름은 "이전 월"·"다음 일"처럼 지금 보기를 따른다. [오늘]은 오늘이 지금 기간 안이면 꺼진다(`aria-disabled`). 업무 막대에 마우스를 올리면 Astryx 툴팁(`role=tooltip`)이 이름과 남은 기간을 보인다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/toolbar --state='{"view":"calendar"}' \
  'see:2026년 12월' 'check:document.querySelector("h3").textContent === "2026년 12월"' \
  'check:[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "오늘").getAttribute("aria-disabled") === "true"' \
  'shot:머리글' 'click-label:다음 월' 'wait-for:document.querySelector("h3").textContent === "2027년 1월"' \
  'click-text:오늘' 'wait-for:document.querySelector("h3").textContent === "2026년 12월"' \
  'click-label:일' 'wait-for:document.querySelector("h3").textContent === "2026년 12월 13일"' \
  'click-label:이전 일' 'wait-for:document.querySelector("h3").textContent === "2026년 12월 12일"' \
  'click-label:월' 'wait-for:document.querySelector("h3").textContent === "2026년 12월"' \
  'hover-js:[...document.querySelectorAll(".tk-bar")].find((b) => b.textContent.includes("D+5"))' \
  'wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.textContent.includes("관리자 주문 목록 개선 · D+5"))' \
  'shot:툴팁'
```

보여야 할 것: `머리글.png`에서 머리글 단추가 앱의 다른 단추와 같은 모양(세그먼트 컨트롤, 꺼진 [오늘])이고, `툴팁.png`에서 막대 위에 앱의 툴팁이 떠 있다.

## 시나리오 5: "+n개 더보기"는 그날의 일 뷰로

월 뷰만 하루 칸을 일정 5개로 줄이고 "+n개 더보기"를 보인다. 누르면 팝오버 없이 그날의 일 뷰로 간다. 일 뷰와 주 뷰는 일정을 줄이지 않고 모두 보인다(넘친 일정은 주 뷰에서 다른 날로 끈다, #18). 표본 `seed-calendar-more.json`은 12월 15일에 할 일 7개만 있다. 칸 안 체크 상자도 눌러 본다(끌기를 막으려고 mousedown을 멈추는 자리다).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/more-day \
  --seed=scripts/capture/seed-calendar-more.json --state='{"view":"calendar"}' \
  'see:+2개 더보기' 'shot:월뷰' \
  'click-label:할 일 1 완료' 'data:d.tasks.find((t) => t.title === "할 일 1").completedAt !== null' \
  'click-text:+2개 더보기' \
  'wait-for:document.querySelector("h3").textContent === "2026년 12월 15일"' 'see:할 일 7' 'not-see:더보기' 'shot:일뷰' \
  'click-label:주' 'see:할 일 7' 'not-see:더보기' 'shot:주뷰'
```

보여야 할 것: `월뷰.png`에서 "+2개 더보기"가 강조 색 글자이고, `일뷰.png`와 `주뷰.png`에서 할 일 1~7이 모두 보인다(할 일 1은 완료로 줄이 그어져 있다).

## 시나리오 6: 앞으로의 반복 일정

표본의 "주간 보고 작성"은 매주 목요일 10:00 반복이고, 열린 할 일은 밀린 12월 10일이다. 월 뷰는 오늘 완료하면 생길 12월 17일부터 목요일마다 흐리게, 체크 상자 없이 그린다. 같은 날에는 할 일 뒤에 놓는다(12월 24일 11:00 할 일을 더해 본다). 누르면 그 반복 할 일의 상세 패널이 열리고, 다음 달로 넘기면 그 달 기간으로 다시 계산한다(1월 31일의 "월말 배포 회고"가 새로 생긴다).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/upcoming \
  'click-label:할 일 추가' 'type:12월 24일 11:00 회고 준비' 'key:Enter' \
  'data:d.tasks.some((t) => t.title === "회고 준비" && t.scheduled === "2026-12-24" && t.time === "11:00")' \
  'click-label:캘린더' 'see:2026년 12월' \
  'check:[...document.querySelectorAll(".tk-upcoming")].map((e) => e.closest("[data-date]").dataset.date + " " + e.innerText.replace(/\s+/g, " ").trim()).join() === "2026-12-17 10:00 주간 보고 작성,2026-12-24 10:00 주간 보고 작성,2026-12-31 10:00 주간 보고 작성"' \
  'check:[...document.querySelectorAll(".tk-upcoming")].every((e) => !e.querySelector("input") && Number(getComputedStyle(e).opacity) < 1)' \
  'check:(t => t.includes("회고 준비") && t.indexOf("회고 준비") < t.indexOf("주간 보고 작성"))(document.querySelector("[data-date=\"2026-12-24\"]").innerText)' \
  'shot:월뷰' 'click:.tk-upcoming' \
  'wait-for:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름" && i.value === "주간 보고 작성")' 'shot:상세' \
  'click-label:다음 월' 'wait-for:document.querySelector("h3").textContent === "2027년 1월"' \
  'wait-for:[...document.querySelectorAll(".tk-upcoming")].map((e) => e.closest("[data-date]").dataset.date).join() === "2026-12-31,2027-01-07,2027-01-14,2027-01-21,2027-01-28,2027-01-31"'
```

보여야 할 것: `월뷰.png`에서 12월 17·24·31일의 "주간 보고 작성"이 흐린 글자에 반복 표시를 달고 체크 상자 없이 있고, 24일 칸에서는 "회고 준비" 아래에 있다. `상세.png`에서 상세 패널이 "주간 보고 작성"(12월 10일)을 연다.

## 시나리오 7: 마지막에 본 보기(월·주·일)로 다시 연다

보기는 앱 데이터가 아니라 화면의 localStorage에 남는다. 드라이버는 앱을 다시 켜지 못하므로 화면을 다시 불러와(`location.reload()`) 처음부터 다시 그린다. 다시 불러오기 전 화면이 남아 `wait-for`가 먼저 참이 되지 않게, `window`에 표시를 두고 그 표시가 사라진 뒤를 본다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/calendar/period-memory --state='{"view":"calendar"}' \
  'wait-for:document.querySelector("h3")?.textContent === "2026년 12월"' \
  'click-label:일' 'wait-for:document.querySelector("h3").textContent === "2026년 12월 13일"' \
  'eval:(window.tkBeforeReload = true, setTimeout(() => location.reload(), 0), true)' \
  'wait-for:!window.tkBeforeReload && document.querySelector("h3")?.textContent === "2026년 12월 13일"' 'shot:다시연뒤'
```

보여야 할 것: `다시연뒤.png`가 월 뷰가 아닌 12월 13일 일 뷰이고 [일]이 골라져 있다.

## 함정

- FullCalendar는 누른 뒤 조금 움직여야 끌기로 본다. 그래서 `move-by:20,0`으로 먼저 끌기를 시작하고 나머지를 옮긴다.
- 할 일 앞의 체크 상자를 누른 채 끌면 옮겨지지 않는다(일부러 막음). 할 일은 이름 글자를 잡는다.
- FullCalendar 7의 클래스 이름은 빌드마다 바뀌는 해시다. 날짜 칸은 `[data-date="2026-12-16"]`, 주·일 뷰의 시간 칸 줄은 `[data-time="11:00:00"]`으로 찾는다. 같은 시각의 첫 요소는 왼쪽 시각 글자이고 마지막 요소가 칸 줄이다.
- 이미 시각이 있는 할 일을 끌 때 30분 칸의 시작으로 맞추는 규칙(09:45 → 09:30)은 도메인 테스트(`task.move`의 `inTimeSlot`)가 지킨다. 표본에 30분에 맞지 않는 시각이 없어 시나리오로는 보지 않는다.
