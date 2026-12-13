# 타임라인에서 끌어서 기간 바꾸기

타임라인 뷰는 업무를 시간축에 가로 막대로 그린다. 막대를 끌면 기간이 통째로 옮겨지고, 양쪽 끝 손잡이를 끌면 시작일이나 마감만 바뀐다. 놓으면 거부될 기간은 빨간 미리보기로 그리고, 놓으면 원래 자리로 돌아간다. ⌘Z 한 번에 끌기 전으로 돌아간다.

- 명세: `docs/spec-v3.md` "타임라인 뷰", 티켓 `.scratch/v3/issues/04-timeline-view.md`, `05-timeline-drag.md`, ADR 0005
- 코드: `src/renderer/src/views/TimelineView.tsx`, `timelineScale.ts`, `timeline.css`, 도메인 `timeline`·`shiftedPeriod`·`periodProblem`
- 표본: `scripts/capture/seed-timeline.json`. 하루 칸은 32px이다(`timeline.css`의 `--tk-tl-day`). 빈 타임라인은 `scripts/capture/seed-empty.json`

## 시나리오 1: 막대를 이틀 뒤로 옮기고 ⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/move-undo \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'see:접근성 점검' 'wait-for:document.querySelector(".tk-tl-head")?.closest(".astryx-scrollable-area")?.scrollLeft > 0' 'shot:처음' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"]' 'drag:64,0' 'shot:끈뒤' \
  'data:(p => p.start === "2026-12-16" && p.due === "2026-12-18")(d.projects.find((p) => p.name === "접근성 점검"))' \
  'key:Meta+KeyZ' \
  'data:(p => p.start === "2026-12-14" && p.due === "2026-12-16")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:되돌린뒤'
```

보여야 할 것: `끈뒤.png`에서 "접근성 점검" 막대가 두 칸 오른쪽에 있고, `되돌린뒤.png`에서 처음 자리로 돌아온다.

## 시나리오 2: 마감 쪽 끝만 늘이기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/resize-end \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'see:접근성 점검' 'wait-for:document.querySelector(".tk-tl-head")?.closest(".astryx-scrollable-area")?.scrollLeft > 0' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"] .tk-tl-handle[data-edge="end"]' 'drag:32,0' \
  'data:(p => p.start === "2026-12-14" && p.due === "2026-12-17")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:늘인뒤'
```

보여야 할 것: 시작일은 그대로이고 마감만 하루 늘어난다.

## 시나리오 3: 거부되는 끌기는 원래 자리로

시작일 쪽 끝을 마감보다 뒤로 끌면 기간이 맞지 않아(`start-after-due`) 놓아도 바뀌지 않는다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/reject \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'see:접근성 점검' 'wait-for:document.querySelector(".tk-tl-head")?.closest(".astryx-scrollable-area")?.scrollLeft > 0' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"] .tk-tl-handle[data-edge="start"]' \
  'mouse-down:left' 'move-by:128,0' 'wait-for:!!document.querySelector("button.tk-tl-bar[data-invalid]")' 'shot:빨간미리보기' 'mouse-up:left' \
  'wait:300' 'data:(p => p.start === "2026-12-14" && p.due === "2026-12-16")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:놓은뒤'
```

보여야 할 것: `빨간미리보기.png`에서 막대가 오류 색이고, 놓은 뒤에는 처음 기간 그대로다.

## 시나리오 4: 처음 열면 오늘 근처, 앞쪽 기간이 늘어도 보던 자리

타임라인을 열면 오늘이 시간축 왼쪽 가까이(오늘 앞 며칠이 보이게) 온다. 가장 이른 업무를 앞으로 끌어 보이는 기간의 첫날이 바뀌면 칸이 통째로 밀리는데, 스크롤을 그만큼 옮겨 보던 날짜가 제자리에 남는다. 스크롤을 옮기는 코드(`keepPlace`)를 빼면 오늘 칸이 224px 밀려 마지막 `check`가 실패한다(2026-12-13 확인).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/scroll-place \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'wait-for:(() => { const t = document.querySelector(".tk-tl-date[data-today]")?.getBoundingClientRect().x; const n = document.querySelector(".tk-tl-name")?.getBoundingClientRect().right; return t - n >= 0 && t - n <= 6 * 32 })()' 'shot:처음' \
  'hover:button.tk-tl-bar[aria-label^="관리자 주문 목록 개선"]' \
  'eval:window.todayX = Math.round(document.querySelector(".tk-tl-date[data-today]").getBoundingClientRect().x)' 'drag:-224,0' \
  'data:(p => p.start === "2026-11-17" && p.due === "2026-12-01")(d.projects.find((p) => p.name === "관리자 주문 목록 개선"))' \
  'check:Math.abs(Math.round(document.querySelector(".tk-tl-date[data-today]").getBoundingClientRect().x) - window.todayX) <= 1' 'shot:앞으로끈뒤'
```

보여야 할 것: `처음.png`에서 오늘 선이 이름 칸 바로 오른쪽 며칠 뒤에 있고, `앞으로끈뒤.png`에서 막대만 일주일 앞으로 갔을 뿐 오늘 선은 같은 자리다.

## 시나리오 5: 오늘 선은 막대 아래 강조 색, D-n은 이름 칸 끝

오늘 선과 머리줄의 오늘 동그라미는 강조 색(라이트 `rgb(27, 27, 27)`)이고, 선은 막대 아래라 막대 글자를 가리지 않는다. 오늘 선 층은 `pointer-events: none`이라 `elementFromPoint`로는 순서를 볼 수 없어서 쌓는 순서(z-index)를 본다. 남은 기간(D-n)은 이름 칸 끝에 늘 있고(마감 초과 빨강, D-3 이내 노랑), 막대에는 진행률만 있다(#2 1·2·3·10번).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/today-due \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'see:결제 페이지 리뉴얼' \
  'check:getComputedStyle(document.querySelector(".tk-tl-today").parentElement).zIndex === "auto"' \
  'check:getComputedStyle(document.querySelector(".tk-tl-today")).backgroundColor === "rgb(27, 27, 27)"' \
  'check:getComputedStyle(document.querySelector(".tk-tl-date[data-today] .tk-tl-date__num")).backgroundColor === "rgb(27, 27, 27)"' \
  'check:(n => n("결제 페이지 리뉴얼").endsWith("D-5") && n("쿠폰 API 연동").endsWith("D+2") && n("접근성 점검").endsWith("D-3"))((name) => [...document.querySelectorAll("button.tk-tl-name")].find((b) => b.textContent.startsWith(name)).textContent)' \
  'check:[...document.querySelectorAll("button.tk-tl-bar .tk-tl-label")].every((l) => /^\d+\/\d+$/.test(l.textContent))' \
  'shot:오늘선과D-n'
```

보여야 할 것: `오늘선과D-n.png`에서 오늘 선이 검정이고, "결제 페이지 리뉴얼"처럼 오늘을 지나는 막대 위로는 선이 보이지 않는다. 이름 칸 끝에 줄마다 D-n이 있고 "쿠폰 API 연동"은 빨강, "접근성 점검"은 노랑이다. 막대 끝에는 "1/3" 같은 진행률만 있다.

## 시나리오 6: 빈 타임라인에서 마감 임박으로

진행 중인 업무가 없으면 안내 문구와 [마감 임박으로 가기] 단추가 있다. 누르면 체크리스트 뷰의 마감 임박 범위로 가서 빠른 추가 입력칸에 포커스를 둔다(#2 6번). 안내 문구에도 "마감 임박"이 있어서 화면 제목(h3)으로 확인한다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/empty \
  --seed=scripts/capture/seed-empty.json --state='{"view":"timeline"}' \
  'see:진행 중인 업무가 없습니다' 'shot:빈안내' \
  'click-text:마감 임박으로 가기' 'wait-for:[...document.querySelectorAll("h3")].some((h) => h.textContent === "마감 임박")' \
  'wait-for:document.activeElement?.placeholder?.startsWith("업무 추가")' 'shot:마감임박'
```

보여야 할 것: `빈안내.png`에 안내 문구 아래 단추가 있고, `마감임박.png`는 체크리스트 뷰의 마감 임박 범위이며 빠른 추가 입력칸에 포커스가 있다(바로 업무를 쓸 수 있다).

## 시나리오 7: 막대와 공휴일의 툴팁, 스크롤해도 남는 이름 칸과 날짜 머리줄

막대에 마우스를 올리면 업무 이름·기간·진행률·남은 기간이, 공휴일 칸에 올리면 공휴일 이름이 툴팁으로 뜬다. 창을 낮춰 세로 스크롤이 생기게 한 뒤 아래로 200, 오른쪽으로 400 굴려도 날짜 머리줄과 이름 칸은 제자리에 있다(#5, #28).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/sticky-tooltip \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'see:접근성 점검' 'wait-for:document.querySelector(".tk-tl-head")?.closest(".astryx-scrollable-area")?.scrollLeft > 0' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"]' \
  'wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.innerText.startsWith("접근성 점검 · 12/14 ~ 12/16 마감"))' 'wait:300' 'shot:막대툴팁' \
  'hover:.tk-tl-date[aria-label$="기독탄신일"]' \
  'wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.innerText === "기독탄신일")' 'wait:300' 'shot:공휴일툴팁' \
  'viewport:1320,500' \
  'eval:(() => { const sc = document.querySelector(".tk-tl-head").closest(".astryx-scrollable-area"); window.tl = { sc, left: sc.scrollLeft, head: document.querySelector(".tk-tl-head").getBoundingClientRect().top, name: document.querySelector(".tk-tl-name").getBoundingClientRect().left }; return sc.scrollHeight > sc.clientHeight })()' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"]' 'wheel:0,200' 'wheel:400,0' 'wait:300' \
  'check:tl.sc.scrollTop > 0 && tl.sc.scrollLeft > tl.left && Math.abs(document.querySelector(".tk-tl-head").getBoundingClientRect().top - tl.head) <= 1 && Math.abs(document.querySelector(".tk-tl-name").getBoundingClientRect().left - tl.name) <= 1' \
  'shot:스크롤뒤'
```

보여야 할 것: `막대툴팁.png`에 "접근성 점검 · 12/14 ~ 12/16 마감 · 진행률 0/2 · D-3 · 영업일 3"이, `공휴일툴팁.png`에 12월 25일 칸 위로 "기독탄신일"이 뜬다. `스크롤뒤.png`에서 막대와 날짜는 움직였지만 맨 위 날짜 머리줄과 왼쪽 이름 칸은 그대로 보인다.

## 시나리오 8: 끌기 문턱 5px과 끝 손잡이 8px

막대를 누른 채 6px 움직이면 끌기가 시작된다(놓아도 하루가 안 되어 기간은 그대로이고, 끈 뒤라 상세 패널을 열지 않는다). 4px만 움직이면 끌기가 아니라 눌러서 상세 패널을 연 것이다. 끝 손잡이는 8px이고, 손잡이를 잡고 끌면 기간의 끝만 끈다(#6, #28). 이 값이 손에 맞는지는 사람이 트랙패드로 써 보고 정한다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/drag-threshold \
  --seed=scripts/capture/seed-timeline.json --state='{"view":"timeline"}' \
  'see:접근성 점검' 'wait-for:document.querySelector(".tk-tl-head")?.closest(".astryx-scrollable-area")?.scrollLeft > 0' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"]' 'mouse-down:left' 'move-by:6,0' \
  'check:document.querySelector("button.tk-tl-bar[aria-label^=\"접근성 점검\"]").dataset.drag === "move"' 'mouse-up:left' 'wait:300' \
  'check:!document.querySelector("button.tk-tl-bar[aria-label^=\"접근성 점검\"]").hasAttribute("data-selected")' \
  'data:(p => p.start === "2026-12-14" && p.due === "2026-12-16")(d.projects.find((p) => p.name === "접근성 점검"))' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"]' 'mouse-down:left' 'move-by:4,0' \
  'check:!document.querySelector("button.tk-tl-bar[aria-label^=\"접근성 점검\"]").hasAttribute("data-drag")' 'mouse-up:left' \
  'wait-for:document.querySelector("button.tk-tl-bar[aria-label^=\"접근성 점검\"]").hasAttribute("data-selected")' 'shot:누른뒤' \
  'check:getComputedStyle(document.querySelector("button.tk-tl-bar[aria-label^=\"접근성 점검\"] .tk-tl-handle[data-edge=\"end\"]")).width === "8px"' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"] .tk-tl-handle[data-edge="end"]' 'mouse-down:left' 'move-by:6,0' \
  'check:document.querySelector("button.tk-tl-bar[aria-label^=\"접근성 점검\"]").dataset.drag === "end"' 'shot:끝손잡이' 'mouse-up:left'
```

보여야 할 것: `누른뒤.png`에서 "접근성 점검" 막대가 선택되고 오른쪽에 그 업무의 상세 패널이 열려 있다. `끝손잡이.png`에서 막대의 마감 쪽 끝 손잡이가 보이고 끄는 중인 날짜가 적혀 있다.

## 함정

- 처음 열면 오늘로 스크롤하는 데 몇 프레임이 걸린다(느린 맥에서는 더. #30의 GitHub 맥 시험에서 드러남). 그 전에 막대 자리를 재면 스크롤 뒤에 엉뚱한 곳을 누른다. 막대를 다루기 전에 `wait-for:`로 스크롤이 끝나기를 기다린다(#30).
- 막대는 끌기 문턱(5px)을 넘어야 끌기로 본다. 그보다 짧게 움직이면 눌러서 상세 패널을 연 것이 된다.
- 끝 손잡이는 막대가 짧으면(`data-label="outside"`) 좁다. 손잡이 가운데를 잡도록 선택자로 손잡이를 고른다.
