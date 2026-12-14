# 완료 목록

완료 목록 범위는 완료한 업무와 할 일을 완료한 날짜별로, 최근 것부터 모아 보이고 입력창이 없다. 업무는 직접 완료하고, 남은 할 일이 있으면 "남은 할 일 n개도 완료 처리할까요?"를 묻는다. 완료한 업무는 사이드바에서 빠져 완료 목록으로 간다. 완료 목록에서 체크를 풀면 할 일은 진행 중으로, 업무는 되돌리기로 돌아간다.

- 명세: `docs/spec-v1.md` 3.1 "체크리스트 뷰"·4.3 "완료", `docs/spec-v2.md` "범위와 사이드바"
- 코드: `src/renderer/src/views/ChecklistView.tsx`, `src/renderer/src/views/common.tsx`의 `useProjectCompletion`, 도메인 `scopeView`의 `completedGroups`·`task.toggle`·`project.complete`·`project.reopen`

## 시나리오 1: 할 일을 체크하고 완료 목록에서 풀기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/completed/task-check-uncheck \
  'click-label:리뷰 회의 완료' \
  'data:d.tasks.find((t) => t.title === "리뷰 회의").completedAt?.startsWith("2026-12-13")' \
  'click-text:완료 목록' 'see:12월 13일 (일) 완료 · 1' \
  'check:document.body.innerText.indexOf("12월 13일 (일) 완료") < document.body.innerText.indexOf("12월 9일 (수) 완료")' \
  'check:!document.querySelector("input[placeholder*=\"추가\"]")' 'shot:체크뒤' \
  'click-label:리뷰 회의 완료' \
  'data:d.tasks.find((t) => t.title === "리뷰 회의").completedAt === null' 'not-see:리뷰 회의' 'shot:푼뒤'
```

보여야 할 것: `체크뒤.png`에서 완료 목록 맨 위 "12월 13일 (일) 완료" 묶음에 줄이 그어진 "리뷰 회의"가 있고, 그 아래로 12월 9일, 12월 8일 묶음이 이어진다. 빠른 추가 입력칸은 없다. 사이드바의 오늘·기본함·회의 개수가 하나씩 줄었다가, 체크를 풀면 완료 목록에서 빠지고 개수도 처음(오늘 9, 기본함 3, 회의 3)으로 돌아온다.

## 시나리오 2: 업무를 완료하고 완료 목록에서 되돌리기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/completed/project-complete-reopen \
  'click-text:고도몰' 'click-label:접근성 점검 업무 완료' 'see:남은 할 일 1개도 완료 처리할까요?' 'wait:800' 'shot:확인창' \
  'click-text:완료 처리' \
  'data:d.projects.find((p) => p.name === "접근성 점검").completedAt !== null && d.tasks.find((t) => t.title === "스크린리더 테스트").completedAt !== null' \
  'not-see:접근성 점검' 'shot:완료뒤' \
  'click-text:완료 목록' 'see:접근성 점검' 'see:스크린리더 테스트' 'shot:완료목록' \
  'click-label:접근성 점검 업무 완료' \
  'data:d.projects.find((p) => p.name === "접근성 점검").completedAt === null && d.tasks.find((t) => t.title === "스크린리더 테스트").completedAt !== null' \
  'see:D-3 · 영업일 3' 'shot:되돌린뒤'
```

보여야 할 것: `확인창.png`에 "남은 할 일 1개도 완료 처리할까요?"와 [취소]·[완료 처리]가 있다. 완료하면 "접근성 점검"이 고도몰 리스트와 사이드바에서 빠지고(고도몰 개수 2 → 1), 완료 목록 "12월 13일 (일) 완료" 묶음에 업무와 그 할 일이 함께 있다. 되돌리면 업무만 사이드바로 돌아오고, "스크린리더 테스트"는 완료 목록에 남는다.

## 함정

- 체크 상자는 `click-label:<할 일 이름> 완료`, 업무는 `click-label:<업무 이름> 업무 완료`로 누른다. 할 일 줄을 누르면 체크가 아니라 상세 패널이 열린다.
- 완료 목록에도 숨은 검색 입력칸(업무·할 일 찾기)이 있다. 입력창이 없는지는 "추가" 입력칸으로 본다.
- "주간 보고 작성"은 반복 할 일이다. 체크하면 다음 할 일(12월 17일)이 생기고, 완료 목록에서 체크를 풀어도 그 할 일은 남는다(`docs/spec-v2.md` 사용자 이야기 9). 체크하고 푸는 시나리오에는 반복 없는 할 일을 쓴다.
- 완료 시각은 화면의 지금(`--today`)으로 저장된다. 그래서 완료한 일은 늘 "12월 13일 (일) 완료" 묶음에 들어간다.
