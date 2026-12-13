# 타임라인에서 끌어서 기간 바꾸기

타임라인 뷰는 업무를 시간축에 가로 막대로 그린다. 막대를 끌면 기간이 통째로 옮겨지고, 양쪽 끝 손잡이를 끌면 시작일이나 마감만 바뀐다. 놓으면 거부될 기간은 빨간 미리보기로 그리고, 놓으면 원래 자리로 돌아간다. ⌘Z 한 번에 끌기 전으로 돌아간다.

- 명세: `docs/spec-v3.md` "타임라인 뷰", 티켓 `.scratch/v3/issues/04-timeline-view.md`, `05-timeline-drag.md`, ADR 0005
- 코드: `src/renderer/src/views/TimelineView.tsx`, `timelineScale.ts`, `timeline.css`, 도메인 `timeline`·`shiftedPeriod`·`periodProblem`
- 표본: `scripts/capture/seed-timeline.json`. 하루 칸은 32px이다(`timeline.css`의 `--tk-tl-day`)

## 여정 1: 막대를 이틀 뒤로 옮기고 ⌘Z

```bash
SEED=scripts/capture/seed-timeline.json STATE='{"view":"timeline"}' \
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/move-undo \
  'see:접근성 점검' 'shot:처음' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"]' 'drag:64,0' 'shot:끈뒤' \
  'data:(p => p.start === "2026-12-16" && p.due === "2026-12-18")(d.projects.find((p) => p.name === "접근성 점검"))' \
  'key:Meta+KeyZ' \
  'data:(p => p.start === "2026-12-14" && p.due === "2026-12-16")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:되돌린뒤'
```

보여야 할 것: `끈뒤.png`에서 "접근성 점검" 막대가 두 칸 오른쪽에 있고, `되돌린뒤.png`에서 처음 자리로 돌아온다.

## 여정 2: 마감 쪽 끝만 늘이기

```bash
SEED=scripts/capture/seed-timeline.json STATE='{"view":"timeline"}' \
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/resize-end \
  'see:접근성 점검' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"] .tk-tl-handle[data-edge="end"]' 'drag:32,0' \
  'data:(p => p.start === "2026-12-14" && p.due === "2026-12-17")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:늘인뒤'
```

보여야 할 것: 시작일은 그대로이고 마감만 하루 늘어난다.

## 여정 3: 거부되는 끌기는 원래 자리로

시작일 쪽 끝을 마감보다 뒤로 끌면 기간이 맞지 않아(`start-after-due`) 놓아도 바뀌지 않는다.

```bash
SEED=scripts/capture/seed-timeline.json STATE='{"view":"timeline"}' \
node .claude/skills/verify-tasker/driver.mjs out/verify/timeline/reject \
  'see:접근성 점검' \
  'hover:button.tk-tl-bar[aria-label^="접근성 점검"] .tk-tl-handle[data-edge="start"]' \
  'mouse-down:left' 'move-by:128,0' 'wait-for:!!document.querySelector("button.tk-tl-bar[data-invalid]")' 'shot:빨간미리보기' 'mouse-up:left' \
  'wait:300' 'data:(p => p.start === "2026-12-14" && p.due === "2026-12-16")(d.projects.find((p) => p.name === "접근성 점검"))' 'shot:놓은뒤'
```

보여야 할 것: `빨간미리보기.png`에서 막대가 오류 색이고, 놓은 뒤에는 처음 기간 그대로다.

## 함정

- 막대는 끌기 문턱(5px)을 넘어야 끌기로 본다. 그보다 짧게 움직이면 눌러서 상세 패널을 연 것이 된다.
- 끝 손잡이는 막대가 짧으면(`data-label="outside"`) 좁다. 손잡이 가운데를 잡도록 선택자로 손잡이를 고른다.
