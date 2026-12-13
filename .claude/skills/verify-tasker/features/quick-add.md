# 자연어 빠른 추가

체크리스트 뷰 위의 입력칸에 "내일 오후 3시 리뷰"처럼 쓰면 날짜·시각·반복을 읽어 할 일(리스트 범위에서는 업무)을 만든다. 입력하는 동안 아래 미리보기 줄에 읽은 결과가 보이고, ✕를 누르면 날짜로 읽지 않는다.

- 명세: `docs/spec-v3.md` "빠른 추가", 티켓 `.scratch/v3/issues/02-natural-date-quick-add.md`
- 코드: `src/shared/domain/quickAddSentence.ts`(문장 해석), `src/renderer/src/app/quickAddEnter.ts`(한글 조합과 Enter), `src/renderer/src/views/ChecklistView.tsx`
- 고친 결함: 59da506. 조합 중인 마지막 글자가 미리보기에 늦게 보였고, 조합 중 Enter가 할 일을 만들지 않았다. 59da506 이전의 `ChecklistView.tsx`로 되돌리면 시나리오 1의 `see:이름: 리뷰`와 `data:`가 실패한다(2026-12-13 확인)

## 시나리오 1: 한글 조합 중 Enter 한 번으로 한 번만 추가

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/quick-add/ime-enter \
  'click:input[placeholder^="할 일 추가"]' 'type:내일 오후 3시 리' 'compose:뷰' \
  'see:이름: 리뷰' 'shot:조합중' \
  'key:Enter' 'type:뷰' \
  'data:d.tasks.filter((t) => t.title === "리뷰" && t.time === "15:00").length === 1' \
  'check:document.activeElement.value === ""' 'shot:추가후'
```

보여야 할 것: `조합중.png`에서 입력칸 끝의 "뷰"가 조합 중으로 표시되고, 미리보기 줄이 "(내일 날짜) 15:00 · 이름: 리뷰"다. 추가한 뒤 입력칸이 비고, 할 일 "리뷰"가 내일 15:00으로 하나만 저장된다(오늘 범위라 목록에는 보이지 않는다).

## 시나리오 2: 매주 반복

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/quick-add/weekly \
  'click:input[placeholder^="할 일 추가"]' 'type:매주 월요일 주간 보고' 'see:이름: 주간 보고' 'shot:미리보기' 'key:Enter' \
  'data:d.tasks.some((t) => t.title === "주간 보고" && t.recurrence?.kind === "weekly" && t.recurrence.weekdays.join() === "1")'
```

보여야 할 것: 미리보기 줄에 다음 월요일과 매주 반복이 보이고, "주간 보고"가 매주 월요일 반복으로 저장된다.

## 시나리오 3: 리스트 범위에서 업무 마감

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/quick-add/project-due \
  'click-text:샵바이' 'click:input[placeholder^="업무 추가"]' 'type:금요일까지 기획서' 'see:이름: 기획서' 'shot:미리보기' 'key:Enter' \
  'data:(p => p && new Date(`${p.due}T00:00`).getDay() === 5)(d.projects.find((p) => p.name === "기획서"))' 'see:기획서' 'shot:추가후'
```

보여야 할 것: 업무 "기획서"가 샵바이 리스트에 생기고 마감이 금요일이다.

## 시나리오 4: 날짜로 읽지 않기(✕)

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/quick-add/ignore \
  'click:input[placeholder^="할 일 추가"]' 'type:내일 오후 3시 리뷰' 'see:이름: 리뷰' \
  'click:button[aria-label="날짜로 읽지 않기"]' 'click:input[placeholder^="할 일 추가"]' 'key:Enter' \
  'data:d.tasks.some((t) => t.title === "내일 오후 3시 리뷰" && t.time === null)' 'shot:추가후'
```

보여야 할 것: 쓴 글자 그대로가 제목이고 시각이 없다. 예정일은 범위의 기본값(오늘)이다.

## 함정

- "내일", "금요일까지"는 화면의 오늘(`--today`, 기본 2026-12-13 일요일)에서 센다. 내일은 12월 14일, 금요일까지는 12월 18일이다.
- 조합 중 Enter를 흉내 내는 순서는 [SKILL.md](../SKILL.md) "함정"에 있다.
