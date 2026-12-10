# 12: 캘린더의 앞으로의 반복 일정

**What to build:** 캘린더의 월·주·일 뷰에서 반복 할 일의 앞으로의 날짜를 흐리게 미리 보여 준다. 누르면 지금 열려 있는 반복 할 일이 열린다.

**Blocked by:** 05, 10

**Status:** ready-for-agent

**권장 effort:** high · **참고:** `docs/spec-v2.md` 구현 결정 → 반복 규칙의 동작, 캘린더

- [ ] 보이는 기간 안에서 열린 반복 할 일의 반복 규칙으로 앞으로의 날짜를 계산해 흐리게 그린다. 저장하지 않는다. 끝나는 날을 넘지 않는다
- [ ] 흐린 일정을 누르면 열린 반복 할 일의 상세 패널이 열린다. 흐린 일정은 체크하거나 끌 수 없다
- [ ] 오늘·다음 7일 범위에는 앞으로의 반복 일정이 나오지 않는다
- [ ] 리스트 걸러 보기가 적용되고, 휴지통에 있는 반복 할 일은 그리지 않는다
- [ ] 도메인 테스트(캘린더 질의 결과: 날짜 계산, 끝나는 날, 월말)와 캡처(월·주 뷰)

## Comments

- 2026-12-10 (티켓 06에서 넘김) 휴지통의 할 일은 반복 규칙(`recurrence`)을 그대로 갖고 있다(복원하면 반복이 돌아오게). 그래서 앞으로의 반복 일정은 `data.tasks`가 아니라 휴지통 밖 목록 `indexOf(data).tasks`에서 열린 반복 할 일을 골라야 한다. 지금 `calendar()`도 이 목록을 쓴다.
- 2026-12-10 (티켓 11에서 넘김) 앞으로의 반복 일정이 끌리지 않게 하는 방법
  - 일정에 `editable: false`를 준다. 완료한 할 일과 같은 방식이다(`CalendarView`의 events).
  - `CalendarView`의 `Item`에 새 종류(예: `'upcoming'`)를 더하면 `dropCommand`의 switch와 `eventClick`의 `onSelect({ kind: entry.kind, … })`가 타입 검사에서 걸린다. `dropCommand`에는 null(원래 자리로)을 돌려주는 case를 두고, `eventClick`은 열린 반복 할 일(`{ kind: 'task', id: 열린 할 일 id }`)을 열게 한다. `resizeCommand`와 `eventAllow`는 업무만 보므로 그대로 둬도 된다.
  - 일정 id는 업무·할 일 id와 겹치면 안 된다. FullCalendar가 events를 다시 읽을 때 공개 id로 내부 일정을 찾는다(조사 3.8). 예: `<할 일 id>@<날짜>`.
  - 흐린 일정에 체크박스를 그리지 않으면 `.tk-check`의 mousedown 처리는 필요 없다.

