# 휴지통과 검색

상세 패널의 삭제는 업무와 할 일을 확인창 없이 휴지통으로 옮긴다(30일 뒤 영구 삭제). 업무를 지우면 그 할 일도 함께 들어간다. 휴지통 범위에서 복원하거나, 줄마다 영구 삭제하거나, 휴지통을 비운다. 영구 삭제와 비우기만 확인창을 띄우고, 앱을 끄기 전까지 ⌘Z로 실행 취소할 수 있다. 검색(⌘K)은 이름, 메모, 태그 이름으로 업무와 할 일을 찾아 연다.

- 명세: `docs/spec-v2.md` "휴지통과 실행 취소"·"휴지통·실행 취소의 화면 동작", `docs/spec-v1.md` 3.3 "검색"
- 코드: `src/renderer/src/app/useTrash.tsx`, `src/renderer/src/views/ChecklistView.tsx`(휴지통 머리글, `trashActions`), `src/renderer/src/views/rows.tsx`의 `TrashRowItem`, `src/renderer/src/views/SearchPalette.tsx`, 도메인 `search`·`task.restore`·`task.purge`·`project.purge`·`trash.empty`·`purgeExpiredTrash`

## 시나리오 1: 할 일을 지우고 휴지통에서 복원

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/trash-search/delete-restore \
  'click-text:다음 7일' 'click-text:QA 대응' 'click-text:삭제' \
  'data:d.tasks.find((t) => t.title === "QA 대응").deletedAt !== null' 'see:실행 취소' 'shot:지운뒤' \
  'click-text:휴지통' 'see:QA 대응' 'shot:휴지통' 'click-text:복원' \
  'data:d.tasks.find((t) => t.title === "QA 대응").deletedAt === null' 'shot:복원뒤'
```

보여야 할 것: 지우면 아래에 실행 취소 알림이 뜨고, 휴지통 범위에 "QA 대응"이 복원·영구 삭제 단추와 함께 있다. 복원하면 휴지통에서 빠진다.

## 시나리오 2: 검색으로 찾아 열기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/trash-search/search-open \
  'click-label:검색 (⌘K)' 'type:스크린리더' 'see:스크린리더 테스트' 'shot:검색' \
  'key:ArrowDown' 'key:Enter' \
  'wait-for:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름" && i.value === "스크린리더 테스트")' 'shot:연뒤'
```

보여야 할 것: 결과에 "스크린리더 테스트 · 할 일 · 접근성 점검 · 12/15"가 보이고, 고르면 그 할 일의 상세 패널이 열린다.

## 시나리오 3: 업무를 영구 삭제하고 ⌘Z

업무를 지워 그 할 일과 함께 휴지통에 넣고, 업무 줄에서 영구 삭제한다. 확인창에서 취소하면 그대로이고, 확인하면 업무와 함께 지운 할 일이 없어진다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/trash-search/purge-project \
  'click-text:접근성 점검' 'click-text:삭제' \
  'data:d.projects.find((p) => p.name === "접근성 점검").deletedAt !== null && d.tasks.find((t) => t.title === "스크린리더 테스트").deletedAt !== null' \
  'click-text:휴지통' 'see:스크린리더 테스트' \
  'click-text:영구 삭제' "see:'접근성 점검' 업무를 영구 삭제할까요?" 'see:함께 지운 할 일도 영구 삭제합니다.' 'wait:800' 'shot:확인창' \
  'click-text:취소' 'wait:500' 'check:!document.querySelector("dialog[open]")' 'data:d.projects.some((p) => p.name === "접근성 점검")' \
  'click-text:영구 삭제' 'click:dialog[open] button[data-variant=destructive]' \
  'data:!d.projects.some((p) => p.name === "접근성 점검") && !d.tasks.some((t) => t.title === "스크린리더 테스트")' \
  'see:휴지통이 비어 있습니다' 'shot:영구삭제뒤' \
  'key:Meta+KeyZ' \
  'data:d.projects.find((p) => p.name === "접근성 점검")?.deletedAt != null && d.tasks.find((t) => t.title === "스크린리더 테스트")?.deletedAt != null' \
  'see:스크린리더 테스트' 'shot:실행취소뒤'
```

보여야 할 것: `확인창.png`에 "'접근성 점검' 업무를 영구 삭제할까요?"와 "함께 지운 할 일도 영구 삭제합니다. 앱을 끄기 전까지는 ⌘Z로 실행 취소할 수 있습니다.", 빨간 [영구 삭제]가 있다. 휴지통에는 업무 줄 아래에 함께 지운 "스크린리더 테스트"가 묶여 있다. 영구 삭제하면 빈 휴지통 안내가 뜨고 [휴지통 비우기]가 꺼진다. ⌘Z로 두 줄이 휴지통에 돌아온다.

## 시나리오 4: 휴지통 비우기, ⌘Z, ⇧⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/trash-search/empty-trash \
  'click-text:리뷰 회의' 'click-text:삭제' 'see:삭제함' 'click-text:스탠드업' 'click-text:삭제' \
  'data:["리뷰 회의", "스탠드업"].every((title) => d.tasks.find((t) => t.title === title)?.deletedAt != null)' \
  'click-text:휴지통' 'see:리뷰 회의' 'see:스탠드업' \
  'click-label:휴지통 비우기' 'see:휴지통을 비울까요?' 'see:휴지통의 모든 업무와 할 일을 영구 삭제합니다.' 'wait:800' 'shot:확인창' \
  'click-label:비우기' \
  'data:!d.tasks.some((t) => ["리뷰 회의", "스탠드업"].includes(t.title))' 'see:휴지통이 비어 있습니다' \
  'check:[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "휴지통 비우기").getAttribute("aria-disabled") === "true"' 'shot:비운뒤' \
  'key:Meta+KeyZ' \
  'data:["리뷰 회의", "스탠드업"].every((title) => d.tasks.find((t) => t.title === title)?.deletedAt != null)' 'see:리뷰 회의' \
  'check:[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "휴지통 비우기").getAttribute("aria-disabled") !== "true"' 'shot:실행취소뒤' \
  'key:Meta+Shift+KeyZ' \
  'data:!d.tasks.some((t) => ["리뷰 회의", "스탠드업"].includes(t.title))' 'see:휴지통이 비어 있습니다'
```

보여야 할 것: `확인창.png`에 "휴지통을 비울까요?"와 [취소]·빨간 [비우기]가 있고, 뒤로 지운 두 할 일이 "12월 13일 (일) 삭제" 묶음에 보인다. 비우면 두 할 일이 데이터에서 없어지고 [휴지통 비우기]가 꺼진다. ⌘Z로 둘이 휴지통에 돌아오고, ⇧⌘Z로 다시 비워진다.

## 함정

- 검색 입력칸에서 Enter만 누르면 열리지 않는다. 화살표로 결과를 고른 뒤 Enter를 누르거나 결과를 누른다.
- "QA 대응"은 오늘 범위에 없다(12월 19일). 다음 7일 범위에서 연다.
- 표본 데이터의 휴지통은 비어 있다. 영구 삭제·비우기 시나리오는 먼저 상세 패널의 [삭제]로 휴지통에 넣는다.
- `click-text:영구 삭제`는 문서 순서로 첫 단추, 곧 맨 위 줄의 것을 누른다. 업무를 지우면 업무 줄이 함께 지운 할 일 줄보다 위에 있다. 어느 줄을 눌렀는지는 확인창 제목으로 본다.
- 확인창이 열려도 휴지통 줄의 [영구 삭제]가 뒤에 남아 있어, 확인창의 [영구 삭제]는 `click:dialog[open] button[data-variant=destructive]`로 누른다. 닫힌 확인창도 문서에 남아 있으므로 `[open]`을 붙인다.
- 꺼진 [휴지통 비우기]는 `disabled`가 아니라 `aria-disabled="true"`다.
