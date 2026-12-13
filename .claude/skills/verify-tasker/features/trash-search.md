# 휴지통과 검색

상세 패널의 삭제는 할 일을 휴지통으로 옮긴다(30일 뒤 영구 삭제). 휴지통 범위에서 복원하거나 영구 삭제한다. 검색(⌘K)은 제목, 메모, 태그 이름으로 업무와 할 일을 찾아 연다.

- 명세: `docs/spec-v2.md` "휴지통과 실행 취소"·"휴지통·실행 취소의 화면 동작", `docs/spec-v1.md` 3.3 "검색"
- 코드: `src/renderer/src/app/useTrash.tsx`, `src/renderer/src/views/SearchPalette.tsx`, 도메인 `search`·`task.restore`·`purgeExpiredTrash`

## 여정 1: 할 일을 지우고 휴지통에서 복원

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/trash-search/delete-restore \
  'click-text:다음 7일' 'click-text:QA 대응' 'click-text:삭제' \
  'data:d.tasks.find((t) => t.title === "QA 대응").deletedAt !== null' 'see:실행 취소' 'shot:지운뒤' \
  'click-text:휴지통' 'see:QA 대응' 'shot:휴지통' 'click-text:복원' \
  'data:d.tasks.find((t) => t.title === "QA 대응").deletedAt === null' 'shot:복원뒤'
```

보여야 할 것: 지우면 아래에 실행 취소 알림이 뜨고, 휴지통 범위에 "QA 대응"이 복원·영구 삭제 단추와 함께 있다. 복원하면 휴지통에서 빠진다.

## 여정 2: 검색으로 찾아 열기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/trash-search/search-open \
  'click-label:검색 (⌘K)' 'type:스크린리더' 'see:스크린리더 테스트' 'shot:검색' \
  'key:ArrowDown' 'key:Enter' \
  'wait-for:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "할 일 이름" && i.value === "스크린리더 테스트")' 'shot:연뒤'
```

보여야 할 것: 결과에 "스크린리더 테스트 · 할 일 · 접근성 점검 · 12/15"가 보이고, 고르면 그 할 일의 상세 패널이 열린다.

## 함정

- 검색 입력칸에서 Enter만 누르면 열리지 않는다. 화살표로 결과를 고른 뒤 Enter를 누르거나 결과를 누른다.
- "QA 대응"은 오늘 범위에 없다(12월 19일). 다음 7일 범위에서 연다. 실행한 날이 표본 날짜와 멀어지면 범위를 바꿔야 할 수 있다.
