# 모듈 설계 (v1)

[spec-v1.md](../spec-v1.md)를 코드로 옮길 때의 모듈 경계다. 용어는 [GLOSSARY.md](../../GLOSSARY.md)를 따르고, 설계 어휘는 deep module / interface / seam을 쓴다.

## 한 장 그림

```
┌──────────────── renderer (React + Astryx + FullCalendar) ────────────────┐
│  views/*  ── 그리기만 한다. 계산은 도메인 질의 결과를 그대로 쓴다         │
│     │                                                                    │
│  app/useTasker ── { data, today, dispatch(command) }                     │
│     │   dispatch → domain.apply → 상태 교체 → (300ms 묶음) bridge.save   │
└─────┼────────────────────────────────────────────────────────────────────┘
      │ import                      ▲ window.tasker.load/save (IPC)
┌─────▼──────── shared/domain (순수 함수, I/O 없음) ──┐  ┌── preload ──┐
│  apply(data, command, ctx) → data                    │  │ 브리지만    │
│  scopeView / sidebar / calendar / timeline / menuBar │  │             │
│  search / detail                                     │  └──────┬──────┘
└──────────────────────────────────────────────────────┘         │
                                                       ┌─────────▼─────────┐
                                                       │ main/persistence  │
                                                       │ load() / save()   │
                                                       │ 원자적 쓰기, 백업 │
                                                       │ 내보내기·가져오기 │
                                                       └───────────────────┘
```

## 1. 도메인 모듈 `src/shared/domain`

이 앱의 거의 모든 규칙이 여기 모인다. I/O가 없는 순수 함수다.

**인터페이스**

| 함수 | 하는 일 |
|---|---|
| `apply(data, command, ctx)` | 명령 하나를 적용한 **새** `Data`를 돌려준다. 모든 변경은 이 함수 하나로만 한다 |
| `scopeView(data, scope, today, holidays)` | 체크리스트 뷰의 범위 하나를 그룹과 줄로 계산한다. 줄마다 D-n, 영업일(`noHolidayInfo`: 마감이 있는 해의 공휴일 목록이 없음), 진행률, 경고, 할 일의 우선순위, 반복 할 일인지(`recurring`) 같은 값이 들어 있다. 할 일은 같은 날 안에서 시각 없는 것(우선순위 순, 같으면 만든 순서) 먼저, 그다음 시각 순이다. 예정일 없는 할 일끼리도 우선순위 순이다. 휴지통 범위는 지운 날별로 최근 것부터, 업무 줄 바로 아래에 함께 지운 할 일(`deletedWithProject`)을 둔다. 휴지통 범위의 줄에만 복원하면 갈 자리(`restoreTo`: 업무는 리스트·미분류, 할 일은 휴지통 밖의 원래 업무·기본함)가 있고, `project.restore`·`task.restore`와 같은 도우미로 정한다 |
| `sidebar(data, today, holidays)` | 사이드바: 범위별 개수, 리스트 ▸ 업무(D-n), 미분류, 태그(이름 순, 진행 중인 할 일 수) |
| `calendar(data, { hidden, range }, today, holidays)` | 캘린더 뷰에 그릴 업무 막대와 할 일 항목(끌어 옮길 수 있는지 `movable`: `project.move`·`task.move`와 같은 판정), 앞으로의 반복 일정(`upcoming`), 쉬는 날 표시(`days`: 공휴일이거나 쉬는 날인 날마다 `{ date, dayOff, holiday }`, 모든 해). 할 일은 체크리스트 뷰와 같은 순서(날짜 순, 같은 날 안에서 시각 없는 것 우선순위 순 → 시각 순)로 주고, 화면은 이 순서를 칸 안 순서로 넘긴다. 시각 없는 할 일은 주·일 뷰의 종일 줄에, 시각 있는 할 일은 시간 칸에 놓인다. 앞으로의 반복 일정은 저장하지 않고 보이는 기간(`range`: 첫날·마지막 날, 없으면 계산하지 않음) 안에서 휴지통 밖의 열린 반복 할 일로 계산한다. 오늘 완료하면 생길 날짜부터 끝나는 날까지이고, id는 `<할 일 id>@<날짜>`, `taskId`는 누르면 열 지금 열린 반복 할 일이다. 같은 순서 규칙으로 따로 주고, 화면은 같은 날 안에서 할 일 뒤에 놓는다 |
| `timeline(data, today, holidays)` | 타임라인 뷰에 그릴 것(spec-v3 "도메인: 새 질의"). 묶음(`groups`)은 리스트마다 하나(사이드바 순서, `area: { id, name }`)와 맨 아래 미분류(`area: null`)이고, 진행 중인 업무가 없는 묶음은 빠진다. 줄은 리스트 범위·사이드바와 같은 업무 목록(`openProjectsOf`: 휴지통 밖, 완료하지 않음, 마감 순·같으면 이름 순)이고, 줄마다 시작일(`start`, 없으면 null), 마감, 진행률, 다른 질의와 같은 남은 기간(`remaining`), 마감 초과(`overdue`: `remaining.state`가 `'overdue'`), 끌 수 있는지(`movable`: `project.move`와 같은 판정)가 있다. 보이는 기간(`range`: 캘린더와 같은 `{ from, to }`)은 표시할 업무의 시작일·마감과 오늘을 모두 담고 앞뒤로 14일 여유를 둔다(업무가 없으면 오늘 앞뒤 14일). 쉬는 날 표시(`days`)는 캘린더 질의의 `days`와 같은 모양에서 보이는 기간 안의 날만 준다. 주말은 화면이 날짜로 정한다 |
| `menuBar(data, today, holidays)` | 메뉴 막대 아이콘에 보일 것(spec-v3 "도메인: 새 질의", 티켓 07). 오늘 범위 보기(`scopeView`의 `today`)를 그대로 써서 묶음(`groups`: `kind`가 `'slipped'` 밀린 할 일 → `'scheduled'` 오늘, 할 일이 없는 묶음은 없음)과 순서가 체크리스트 뷰와 같다. 할 일마다 `{ id, title, time }`이고 두 묶음을 이어 앞에서부터 `MENU_BAR_LIMIT`(10)개까지만 준다(밀린 할 일만으로 차면 오늘 묶음은 없다). `more`는 잘려서 빠진 수, `total`은 아이콘 옆에 적을 전체 수로 사이드바의 오늘 개수(`counts.today`)와 같다. 오늘 끝낸 일은 들어가지 않는다 |
| `dataCounts(data)` | 가져오기 확인 창에 보일 리스트·업무·할 일 수(`{ areas, projects, tasks }`, 티켓 09). 완료한 것은 세고 휴지통에 든 것은 세지 않는다(가져온 뒤 화면과 같은 기준) |
| `search(data, query, today, holidays)` | 제목과 메모, 할 일에 붙은 태그 이름 검색 |
| `detail(data, ref, today, holidays)` | 상세 패널에 보여줄 업무 또는 할 일. 휴지통에 있으면 null이다. 할 일이면 옮길 수 있는 업무 목록(`projectOptions`)과 붙일 수 있는 태그(`tagOptions`, 이름 순. 태그가 바뀌지 않으면 같은 배열), 반복 규칙을 정할 수 없는 이유(`recurBlockedBy`: `task.recur`가 거부할 오류 코드, 정할 수 있으면 null)도 준다 |
| `nextTaskOf(before, after, id)` | 반복 할 일 `id`를 체크해(`task.toggle`) 새로 생긴 다음 할 일의 id. `after`는 `before`에 그 체크 하나를 적용한 결과다. 다음 할 일이 생기지 않았으면(반복이 없음, 끝나는 날을 넘음, 체크를 풂) null. 데이터에 둘을 잇는 칸이 없어 체크 전후를 견준다 |
| `parseQuickAdd(text, scope, today)` | 빠른 추가 문장 해석(spec-v3 "도메인: 빠른 추가 문장 해석"). 범위가 할 일을 만들면 `{ creates: 'task', title, scheduled, time, recurrence, matched }`, 업무를 만들면 `{ creates: 'project', title, due, matched }`이고, 입력창이 없는 범위는 null이다. 업무 범위는 날짜 말만 마감으로 읽고 시각·반복 말은 제목에 남긴다. `matched`는 알아들은 말(붙은 조사 포함)의 문장 속 위치, `title`은 그 부분과 바로 뒤에 붙은 구두점(`,.!?`, 경계가 허용한 것)을 빼고 공백을 정리한 뒤 앞뒤에 남은 쉼표를 지운 것이다(제목 가운데의 문장부호는 그대로. 구두점은 `matched`에 넣지 않는다). 읽은 말이 없거나 빼니 제목이 비면 쓴 글자 그대로가 제목이고 값은 모두 null이다. 매월 반복은 문장에 쓴 날짜(`monthDay`)를 함께 준다(첫 예정일이 그 날짜가 아닐 수 있다). 결과의 반복은 `RecurrenceInput` 모양이라 빠른 추가 명령에 그대로 넘기고, `monthDay`가 반복 규칙의 기준 날짜가 된다. 화면의 미리보기 줄과 빠른 추가 명령이 이 결과를 같이 쓴다. 규칙은 내부 모듈 `quickAddSentence.ts`의 정규식 목록이고, 날짜 계산은 date-fns로 한다. 시각 규칙: "H시"와 "HH:MM" 모두 앞에 오전·오후를 쓰면 1~12시만 받고(`hourOf`), 맞지 않으면(오후 13:00) 통째로 제목에 남는다. 오전·오후 없는 HH:MM은 24시간이다. 매주 요일 목록: 둘째 요일부터는 쉼표로 구분했거나 붙여 썼거나 "요일"이 붙었거나 앞 요일도 홑글자일 때만 읽는다(앞 요일에 "요일"이 붙었으면 공백만 띄운 홑글자는 제목에 남는다: "매주 월요일 일 정리") |
| `dataProblem(data)` | 데이터 전체가 지금 도메인 타입과 규칙에 맞는지 항목 단위로 본다(내부 모듈 `dataCheck.ts`, 2026-12-11 simplify에서 저장 모듈의 `importCheck.ts`를 옮겨 옴). 맞으면 null, 틀렸으면 "할 일의 시각 형식이 맞지 않습니다"처럼 무엇이 틀렸는지(항목 내용 없이). 리스트·업무·할 일·태그의 필수 칸과 타입(칸 목록은 `satisfies Record<keyof Task, …>`라 타입에 칸이 늘면 타입 검사가 잡는다), 종류마다 id 중복, 업무의 리스트·할 일의 업무·태그 참조, 반복 할 일의 예정일, 쉬는 날 날짜 목록. 날짜·시각·반복 규칙은 명령과 같은 술어(`isISODate`·`isTime`, `recurrence.ts`의 `isRecurrence`: `makeRecurrence`와 같은 간격·요일·날짜 규칙)를 쓴다. 맨 위 모양(버전 2, 배열들)은 부르는 쪽(저장 모듈 `isData`)이 본다. 저장 모듈의 가져오기만 부른다 |
| `periodProblem(start, due)` · `shiftedPeriod(period, due)` | 업무 기간(`Period`: `{ start, due }`) 규칙. `periodProblem`은 기간이 맞지 않는 이유(`'due-required'`·`'invalid-date'`·`'start-after-due'`, 맞으면 null)로 업무 만들기·고치기(`requirePeriod`)와 타임라인 끌기 미리보기(놓으면 거부될 기간을 오류 색으로)가 함께 쓴다. `shiftedPeriod`는 마감을 `due`로 통째로 옮기고 시작일이 있으면 같은 날수만큼 옮긴 기간으로, `project.move`와 타임라인 끌기 미리보기가 함께 쓴다 |
| `isISODate(v)` · `isTime(v)` · `dateParts(iso)` · `isWeekend(iso)` | 날짜 술어와 도우미. `isISODate`는 달력에 있는 `yyyy-MM-dd`인지(명령의 날짜 검사, 빠른 추가 문장의 M월 D일, `dataProblem`), `isTime`은 `HH:mm`(00:00~23:59)인지, `dateParts`는 연·월·일 숫자, `isWeekend`는 토·일인지(쉬는 날 계산, 타임라인 칸 칠하기) |
| `daysOffYear(data, year, holidays)` | 설정 화면 "쉬는 날"의 한 해: 공휴일 목록이 없는 해인지(`noHolidayInfo`), 그 해의 공휴일(이름)과 직접 더하거나 뺀 날을 날짜 순으로. 줄마다 쉬는 날인지(`dayOff`)와 직접 입력(`mark`: `'added'` 직접 더한 날·`'removed'` 쉬는 날에서 뺀 날·null 공휴일 그대로. 공휴일을 더한 것은 null로 본다) |
| `resolveScope(data, scope)` | 지워진(휴지통에 있는 업무 포함) 리스트·업무·태그를 가리키는 범위를 오늘로 돌린다 |
| `homeScopeOf(data, ref)` | 항목이 속한 범위(업무 → 그 업무, 할 일 → 소속 업무 또는 기본함) |
| `startHistory(data)` | 실행 취소할 것이 없는 이력(`UndoHistory`)으로 시작한다. 앱을 켜서 불러온 데이터가 여기서 시작한다 |
| `record(history, command, ctx)` | 사람이 한 명령을 `apply`로 적용하고 이력에 남긴다. 다시 실행할 것은 비운다. 최근 50단계만 남긴다. 내용이 바뀌지 않으면 단계로 남기지 않는다 |
| `undo(history)` / `redo(history)` | 실행 취소·다시 실행. 돌릴 것이 없으면 이력을 그대로 돌려준다 |
| `purgeExpiredTrash(history, today)` | 휴지통에 들어간 지 30일(`TRASH_KEEP_DAYS`)이 다 지난 항목을 영구 삭제한다(지운 날로부터 31일째 되는 날). 단계로 남기지 않고 이력의 사본에도 적용한다. 정리할 것이 없으면 이력을 그대로 돌려준다 |

- 질의는 데이터 하나당 한 번 만드는 색인(업무 찾기, 진행률)을 `WeakMap`에 기억해 두고 쓴다. `apply`가 늘 새 `Data`를 돌려주므로 객체 동일성이 곧 무효화 기준이다. 검색용 소문자 텍스트는 `search`가 불릴 때만 만들고 마지막으로 검색한 데이터 하나의 것만 기억한다(실행 취소 이력의 사본마다 쌓이지 않게). 태그 이름 순 정렬은 `data.tags` 배열을 키로 기억한다.

- 실행 취소 이력은 단계마다 그때의 `Data`를 통째로 기억한다. `apply`가 바뀌지 않은 항목을 그대로 함께 쓰므로 50단계를 들고 있어도 가볍다.
- 사람의 조작이 아닌 변경은 이력에 넣지 않는다. v1 데이터 옮기기는 불러오기 전에 끝나서 이력과 만나지 않는다. 30일 지난 휴지통 정리는 `apply`를 거치지 않는 유일한 변경이다(`purgeExpiredTrash`). 이력이 통째 사본이라 지금 데이터에만 하면 실행 취소 한 번에 정리한 항목이 되살아나므로, 사본마다 30일 지난 휴지통 항목을 없애고 지금 데이터에서 정리한 항목은 사본에서 휴지통 밖에 있어도 없앤다. 정리로 내용이 같아진 단계는 뺀다.

- `ctx = { today, newId, now }`: 시계와 ID 생성기를 바깥에서 받는다. 그래서 테스트에서 시간을 고정할 수 있다.
- 공휴일 목록(`HolidayList = { years, holidays }`)도 질의의 `holidays` 인자로 바깥에서 받는다. 앱은 `src/renderer/src/app/holidays.ts`의 `KOREAN_HOLIDAYS`(`@hyunbinseo/holidays-kr`를 옮긴 것, 인터넷 연결 없음)를 넘기고, 테스트는 날짜를 적은 목록을 넘긴다. 쉬는 날(공휴일 + `daysOff.added` − `daysOff.removed`) 계산은 내부 모듈 `daysOff.ts`(`daysOffOf(data, holidays)`)에 모여 있고, 남은 영업일, 캘린더, 설정 화면(`daysOffYear`)이 함께 쓴다. 색인은 공휴일 목록과 `data.daysOff` 객체를 키로 기억한다.
- 남은 영업일 = 오늘 다음 날부터 마감까지의 평일 − 그 사이 평일에 걸린 쉬는 날. 마감이 있는 해가 `years`에 없으면 주말만 빼고 `noHolidayInfo`를 켠다(마감이 오늘이거나 지났으면 끈다).
- 잘못된 명령은 `DomainError`(코드 포함)를 던진다. 예: 마감 없는 업무, 없는 ID.
- 명령 종류: 리스트·업무·할 일의 생성/수정/삭제(업무·할 일은 휴지통으로), 업무·할 일 복원(`project.restore`, `task.restore`), 업무 완료/되돌리기, 할 일 체크(`task.toggle`: 켜고 끈다. 선택 칸 `done`이 있으면 그 상태로 맞추고, 이미 그 상태면 데이터를 그대로 돌려줘 실행 취소 단계로 남지 않는다. 메뉴 막대 아이콘의 체크가 `done: true`로 쓴다), 빠른 추가(`quickAdd`: 범위에 따라 무엇을 만들지 도메인이 정한다. 문장 해석 결과를 받는다: 할 일이면 `scheduled`·`time`·`recurrence`, 업무면 `due`. 받은 예정일이 없으면 범위의 기본값(오늘·다음 7일은 오늘)이고, 값이 하나도 없으면(null이거나 없음) v2와 같다. 반복이 있으면 같은 명령 안에서 `task.recur`와 같은 검사(예정일이 있어야 함 등)로 규칙까지 정해 실행 취소 한 단계다. 거부되면 할 일도 만들지 않는다), 태그 붙이기(`task.tag`: 이름으로, 없으면 새로 만든다)/떼기(`task.untag`), 태그 이름 바꾸기/지우기(`tag.rename`, `tag.delete`), 반복 규칙 정하기/없애기(`task.recur`), 영구 삭제(`task.purge`, `project.purge`: 휴지통에 있는 것만), 휴지통 비우기(`trash.empty`), 쉬는 날 직접 더하기·빼기·취소(`dayOff.add`·`dayOff.remove`·`dayOff.cancel`: 한 날짜는 `daysOff.added`와 `.removed` 가운데 한쪽에만 두고, 공휴일인지는 보지 않는다), 캘린더 끌기(`project.move`: 마감을 옮기고 시작일이 있으면 같은 날수만큼 옮긴다(`shiftedPeriod`), `task.move`: 예정일과 시각을 놓은 자리로. 주·일 뷰의 시간 칸에 놓았다는 표시(`inTimeSlot`)가 있으면 시각을 그 시각이 든 30분 칸의 시작으로 맞춘다(09:45 → 09:30). 이 둘은 완료한 것을 `not-movable`로 거부한다. 업무 막대 끝 조절은 `project.update`의 마감이다). 영구 삭제와 휴지통 비우기는 사람의 조작이라 보통 명령처럼 실행 취소 한 단계다. 태그 이름은 대소문자 없이 견준다.
- 휴지통: 업무·할 일 삭제는 데이터에서 빼지 않고 `deletedAt`(업무와 함께면 `deletedWithProject`도)을 붙인다. 질의는 색인의 휴지통 밖 목록(`indexOf(data).tasks`·`.projects`, `projectOf`)만 보고, 휴지통 범위만 `data`를 그대로 본다. 새 질의(캘린더의 앞으로의 반복 일정 등)도 이 목록에서 시작한다. 명령은 휴지통의 항목을 없는 것으로 본다(`not-found`): 복원 말고는 바꿀 수 없고, 휴지통의 업무에는 할 일을 넣을 수 없다. 복원은 지금 데이터에 맞춰 자리를 정한다(업무가 휴지통에 있거나 없으면 기본함, 완료된 업무로 돌아가는 할 일은 업무 완료가 했을 대로 완료하고 반복 규칙을 버린다). 업무 완료는 휴지통의 할 일을 건드리지 않는다. 업무를 영구 삭제하면 함께 지운 할 일도 없어지고, 그 전에 따로 지운 할 일은 남아 업무가 비워진다(`projectId: null`, 복원하면 기본함).
- 반복: 반복 규칙은 예정일이 있는 열린 할 일 하나만 가진다. 끌어서(`task.move`) 예정일을 옮기면 n일·n주·n개월·n년마다를 세는 구간이 옮긴 날부터가 된다. 매주의 요일과 매월·매년의 기준 날짜는 규칙에 남은 값 그대로다(상세 패널에서 예정일을 고칠 때와 같다). 매월의 날짜와 매년의 월·일은 `task.recur`가 예정일에서 정하고, 같은 종류로 고칠 때는 그대로 둔다. 매월은 넣은 날짜(`RecurrenceInput`의 `monthDay`, 1~31. 빠른 추가 문장의 "매월 D일")가 있으면 예정일 대신 그 날짜가 기준이다. 그래서 11월에 쓴 "매월 31일"은 11/30에 시작해 12/31로 이어진다. 반복 할 일을 체크하는 `task.toggle` 하나가 완료, 다음 할 일 만들기, 규칙 옮기기를 함께 해서 실행 취소 한 단계가 된다. 다음 할 일은 메모도 이어받되, 목록 기호(`-`·`*`·`+`) 바로 뒤의 체크한 상자(`[x]`·`[X]`)를 빈 상자로 바꾼다(번호 목록·본문 속 `[x]`는 그대로). 완료한 할 일의 메모는 그대로다. 다음 예정일 계산은 내부 모듈 `recurrence.ts`에 있다. 완료할 때 생길 다음 예정일(`nextScheduled`: 지금 예정일과 오늘 중 늦은 날 다음)은 완료와 캘린더의 앞으로의 반복 일정이 함께 써서, 미리 보인 날짜와 실제로 생기는 날짜가 같다. 그다음 날짜는 `nextOccurrence`로 차례로 구한다.

**왜 이 모양인가**
- **변경 입구를 하나로**: 변경이 `apply` 하나로만 들어오므로 규칙이 한곳에 모인다. "업무를 완료하면 남은 할 일도 완료", "리스트를 지우면 업무는 미분류로" 같은 규칙이 여기에 해당한다.
- **화면은 계산하지 않는다**: 화면은 질의 결과를 그리기만 한다. D-n, 밀린 할 일, 정렬 같은 계산이 화면 곳곳에 흩어지지 않는다.
- **테스트도 같은 인터페이스로**: 도메인 테스트는 `apply`와 질의 함수만 호출해서 확인한다. 내부 함수를 직접 부르지 않는다.

## 2. 저장 모듈 `src/main/persistence`

| 함수 | 하는 일 |
|---|---|
| `createPersistence({ dir, now })` | 저장소를 연다. `{ load, save, exportTo, readImport, importData }`를 돌려준다 |
| `load()` | `Data`를 읽는다. 파일이 없으면 빈 `Data`를 돌려준다. 파일이 깨졌으면 깨진 파일을 옆으로 치워 두고 가장 최근의 온전한 백업을 읽는다. 읽은 백업은 바로 `data.json`으로 써 두어, 저장 없이 꺼도 다음에 같은 데이터로 연다 |
| `save(data)` | 임시 파일에 쓴 뒤 이름을 바꾼다. 그날 첫 저장이면 그 전 파일을 `backups/data-YYYY-MM-DD.json`으로 복사하고, 7일치만 남긴다 |
| `exportTo(path, data)` | 내보내기(티켓 09). 맥 저장 창에서 고른 경로에 저장 파일과 같은 형식(버전 2)으로 쓴다. `data.json`과 같은 원자적 쓰기(`<경로>.tmp`에 쓴 뒤 이름 바꾸기)다. 형식이 틀린 데이터(`isData`)는 쓰지 않는다 |
| `readImport(path)` | 가져올 파일(맥 열기 창에서 고른 것)을 불러오기와 같은 규칙으로 읽는다: 버전 2는 그대로, 버전 1은 옮긴다(`load`와 같은 `dataFrom`). 고른 파일은 건드리지 않는다: 깨진 파일을 치우지 않고, `data.v1.json` 사본도 만들지 않는다(고른 파일이 그대로 남으므로). 그다음 항목 단위로 형식을 깊게 확인한다(아래 "가져오기의 깊은 확인", 버전 1은 옮긴 결과를 본다). 못 읽으면 이유를 담은 오류를 던진다: "파일을 읽지 못했습니다(EACCES)" · "파일이 깨졌거나 JSON 파일이 아닙니다" · "Tasker 백업 파일이 아닙니다" · "Tasker 백업 파일이 아닙니다(할 일의 시각 형식이 맞지 않습니다)"처럼 무엇이 틀렸는지 붙인 것 |
| `importData(current, incoming)` | 가져오기(확인 뒤). 지금 데이터 `current`(화면의 것, 저장을 기다리던 변경 포함)를 데이터 폴더에 `data.before-import-YYYYMMDD-HHmmss.json` 사본으로 남기고, `incoming`으로 바꿔 `save`한다. 사본을 못 만들면(새 파일로만 만든다, 같은 이름이 있어도 실패) 바꾸지 않는다. 둘 중 하나라도 형식이 틀리면 사본을 만들기 전에 거부한다. `incoming`은 `readImport`와 같은 깊은 확인도 한다(화면이 되돌려 보낸 것이라서). 사본 경로를 돌려준다(main의 로그용) |

- 파일 위치: `dir`은 main이 넘겨준다. 실제 값은 Electron의 `app.getPath('userData')`로 `~/Library/Application Support/Tasker`다.
- `Data`에는 `version` 필드가 있다. 읽을 때 버전을 확인하고, 형식이 바뀌면 이 모듈 안에서 옮긴다.
- 지금 형식은 버전 2다. 버전 1 파일(가장 최근 백업 포함)을 읽으면 v2에서 더한 자리를 기본값으로 채워 돌려주고, 옮기기 전 파일을 `data.v1.json`으로 복사해 둔다. 사본이 이미 있으면 처음 사본을 그대로 둔다. 사본을 못 만들면 불러오기를 실패로 돌린다(안전망 없이 옮기지 않는다).
- 온전한 버전 1 `data.json`은 켜기만 해서는 고쳐 쓰지 않는다. 첫 저장 때 버전 2 파일이 된다. 저장할 때의 형식 검사(`isData`)는 버전 2만 통과시킨다.
- 테스트는 임시 폴더에 진짜 파일을 만들어서 한다. fs를 흉내 내지 않는다.
- 내보내기·가져오기(티켓 09, spec-v3 "내보내기와 가져오기")
  - 경로는 main이 맥 파일 창에서 받아 넘기고, 이 모듈과 main 밖으로 나가지 않는다. 그래서 새 함수가 던지는 이유에는 Node 오류 문구(경로가 들어 있음) 대신 오류 코드만 넣는다(`errorCode`). 그 이유가 화면의 안내가 된다.
  - 가져오기 전 사본은 데이터 폴더 바로 아래에 두고 지우지 않는다. `backups/`의 7일치 정리는 `backups/` 안의 `data-YYYY-MM-DD.json`만 보므로 섞이지 않는다. 되돌리는 길은 이 사본을 다시 가져오는 것이다(그때 지금 데이터의 사본이 또 남는다). 이름은 깨진 파일 사본(`data.corrupt-<시각>.json`)과 같은 시각 형식이다.
  - `importData`의 `save`가 그날 첫 저장이면 가져오기 전 `data.json`이 그날 백업으로도 복사된다(보통 저장과 같다).
  - 가져오기의 깊은 확인(도메인 `dataProblem`, 2026-12-11 코드 리뷰. 처음에는 이 모듈 안 `importCheck.ts`에 있다가 simplify에서 도메인 규칙과 같은 술어를 쓰도록 도메인으로 옮겼다. 저장 모듈은 부르기만 한다): `isData`는 버전과 맨 위 배열만 보므로, 겉모양만 맞는 파일(예: `deletedAt` 없는 할 일)을 가져오면 `data.json`에 저장된 뒤 화면에서 터지고(`purgeExpiredTrash`) 켤 때마다 같은 데이터로 멈춘다. 그래서 가져오기에서만 지금 도메인 타입(`types.ts`)에 맞춰 본다.
    - 리스트·업무·할 일·태그의 필수 칸과 타입: 문자열, null 허용 여부, 날짜(달력에 있는 `yyyy-MM-dd`), 시각(`HH:mm`), 기록 시각(`yyyy-MM-ddTHH:mm:ss`, 앱이 늘 쓰는 `toLocalDateTime` 형식), 우선순위 값, 반복 규칙 모양(종류, 간격 1~`MAX_INTERVAL` 정수, 끝나는 날, 요일 1~7, 날짜 1~31, 월 1~12). 칸 목록은 `satisfies Record<keyof Task, …>`라 도메인 타입에 칸이 늘면 타입 검사가 잡는다.
    - 종류마다 id 중복, 업무의 리스트·할 일의 업무·태그가 있는 것을 가리키는지, 반복 할 일에 예정일이 있는지(도메인이 다음 예정일을 예정일에서 센다), 쉬는 날이 날짜 목록인지.
    - 이유에는 무엇이 틀렸는지만 쓴다("할 일의 휴지통에 넣은 시각 형식이 맞지 않습니다", "할 일이 가리키는 업무가 없습니다"). 경로와 항목 내용(제목 등)은 넣지 않는다.
    - 앱을 켤 때의 `load()`는 이 확인을 쓰지 않는다. 정상 데이터를 깨진 것으로 잘못 치울 위험이 있어서다.
  - 테스트(`persistence.test.ts` "내보내기와 가져오기"): 내보낸 파일을 다시 가져오면 같은 데이터(고른 폴더에 임시 파일 없음), 버전 1 백업을 옮겨 읽음(고른 파일·데이터 폴더 그대로), 망가진·다른 형식·읽을 수 없는·없는 파일 거부(이유에 경로 없음, 데이터 파일과 고른 파일 그대로), 가져오기 전 사본과 그 사본으로 되돌리기, 사본이 7일치 정리에 지워지지 않음, 사본을 못 만들면 가져오지 않음, 형식이 틀린 데이터는 내보내지도 가져오지도 않음, 내보낼 곳에 못 쓰면 이유에 경로 없음. "가져오기의 형식 확인": 표본(`scripts/capture/seed*.json`)·모든 칸을 담은 데이터·내보낸 파일은 통과, 필수 칸·타입·날짜·시각·우선순위·반복 규칙·id 중복·참조가 틀리면 거부(이유 문구 포함), 버전 1은 옮긴 결과를 봄, 거부하면 데이터 폴더와 고른 파일 그대로(`importData`도 같은 확인).

## 3. 브리지 `src/preload`

`window.tasker = { load(): Promise<IpcResult<Data>>, save(data): Promise<IpcResult>, saveSync(data): IpcResult, onEdit(listener): () => void, onOpenSettings(listener): () => void, sendMenuBar(view): void, onMenuBarCheck(listener): () => void, onMenuBarOpen(listener): () => void, getLoginItem(): Promise<IpcResult<LoginItemStatus>>, setLoginItem(on): Promise<IpcResult<LoginItemStatus>>, openLoginItemsSettings(): Promise<IpcResult>, onFileMenu(listener): () => void, exportData(data): Promise<IpcResult<'saved' | 'canceled'>>, openImportFile(): Promise<IpcResult<Data | null>>, importData(current, incoming): Promise<IpcResult> }`

`IpcResult`는 `{ ok: true, value? } | { ok: false, reason }`이다. main은 실패를 예외로 던지지 않고 이유를 담아 돌려준다.

`saveSync`는 앱을 끝낼 때(창을 실제로 닫을 때) 아직 보내지 않은 저장을 끝내는 용도다. 화면의 `beforeunload`에서 부른다. 창 닫기(⌘W 등)는 창을 숨기기만 해서 이 길로 오지 않고, 숨긴 동안에도 300ms 묶음 저장이 그대로 간다. 실패해도 반드시 `false`를 돌려줘서 화면이 멈추지 않는다.

`onEdit`은 메뉴 막대 "편집"의 실행 취소·다시 실행을 화면에 알린다. main은 기본 역할(`role: 'undo'`, 입력칸의 글자만 다룸) 대신 자기 메뉴 항목(⌘Z·⇧⌘Z)을 두고, 고르면 포커스된 창에 `'undo' | 'redo'`를 보낸다. 글자와 앱 데이터 중 무엇을 실행 취소할지는 화면이 정한다. 붙어 있는 개발자 도구에 포커스가 있으면 화면에 보내지 않고 그 안의 글자만 다룬다.

`onOpenSettings`는 앱 메뉴의 "설정…"(⌘,)을 화면에 알린다. main은 파일 메뉴처럼 창을 먼저 보이고 앱 화면 창에 보낸다(`showAndSend`: `showWindow` 뒤 `sendToApp`, 숨긴 창이어도). 창이 숨어 있으면 포커스된 창이 없어서다(2026-12-11 코드 리뷰). 화면이 그 안에 설정 화면을 띄운다(새 창 없음). 실행 취소·다시 실행(`onEdit`)은 지금처럼 포커스된 창에만 보내고, 창이 없으면 아무것도 하지 않는다.

메뉴 막대 아이콘(티켓 07, `src/main/menuBarIcon.ts`)은 세 가지로 잇는다. 앱 화면이 데이터의 유일한 주인이라(ADR 0006) main은 메뉴를 그리고 고른 것을 화면에 알리기만 한다. 팝오버 창은 없다.
- `sendMenuBar(view)`(화면 → main, 답 없음 `ipcRenderer.send`): 도메인 `menuBar` 질의 결과(`MenuBarView`)를 보낸다. main은 보낸 쪽을 확인하고(`fromApp`) 형식을 확인한 뒤(`security.ts`의 `menuBarViewFrom`) 아이콘 글자와 메뉴를 새로 만든다. 형식이 틀리면 쓰지 않고 `[ipc]` 로그만 남긴다(지금 메뉴 그대로). 형식 확인은 메뉴를 안전하게 만드는 데 필요한 것만 본다(아래 "보안 경계").
- `onMenuBarCheck(listener)`(main → 화면): 메뉴에서 체크한 할 일의 id. 숨긴 창이어도 그 화면에 보낸다(포커스된 창이 아니라 앱 화면 창 하나에).
- `onMenuBarOpen(listener)`(main → 화면): "n개 더 보기"는 `'today'`, "빠른 추가…"는 `'quickAdd'`. main이 창을 먼저 보이고 알린다(`showAndSend`).

메뉴 막대 아이콘(`createMenuBarIcon`)
- 앱을 켤 때(`whenReady`, 창 다음) 만든다. 캡처 실행(`TASKER_SHOT`)에서는 만들지 않는다. 아이콘은 템플릿 이미지 `resources/trayTemplate.png`·`trayTemplate@2x.png`(16·32px, `scripts/tray-icon.mjs`로 만들어 커밋)이고, 패키지에서는 `app.asar/resources/`에 들어간다(`package.json` `build.files`). 읽은 뒤 `setTemplateImage(true)`도 부른다. 다시 실행해도 자리를 지키도록 고정 `guid`를 준다.
- 아이콘 옆 글자(`setTitle`, `monospacedDigit`)는 `total`이고 0이면 비운다. 툴팁은 "Tasker · 오늘 남은 할 일 n개". Dock 배지는 쓰지 않는다.
- 메뉴(내용이 올 때마다 새로 만든다. 항목 글자는 나중에 바꿀 수 없다): 묶음 머리(`type: 'header'`, "밀린 할 일"·"오늘". 체크리스트 묶음 제목과 함께 쓰는 `src/shared/labels.ts`의 `TODAY_GROUP_LABEL`) → 할 일 체크 항목(`type: 'checkbox'`, 시각이 있으면 "09:30 제목") → `more`가 있으면 "n개 더 보기" / 할 일이 없으면 누를 수 없는 "오늘 할 일 없음" → 구분선, "빠른 추가…", "Tasker 열기" → 구분선, "종료"(`app.quit()`, ⌘Q와 같은 `before-quit` 길). 화면이 아직 내용을 보내지 않았으면(불러오는 중·불러오기 실패) 할 일 구역 없이 아래 항목만 둔다.
- 항목 글자: macOS 메뉴는 글자 속 `&`를 Windows식 단축키 표시로 보고 지우고 `&&`를 `&` 하나로 보인다(Chromium `FixUpWindowsStyleLabel`, Electron 메뉴가 쓴다). 그래서 제목의 `&`는 두 번 써서 넘긴다. `...`가 `…`로 바뀌는 것은 막을 수 없다. 제목이 40자(자소 묶음)를 넘으면 39자 뒤에 …를 붙이고 전체 제목을 항목 툴팁으로 둔다.
- 체크 항목을 누르면 Electron이 체크 표시를 켜는데, main은 그것을 다시 끄고 화면에 id만 알린다. 화면이 체크를 적용하면 새 내용이 와서 그 항목이 빠진다.
- "Tasker 열기"는 `showWindow()`다. Electron의 `show()`는 앱을 앞으로 가져오기(`activateIgnoringOtherApps:`)까지 부르지만 macOS 14부터 앱 활성화는 시스템이 허락할 때만 된다. 개발 실행에서 inspector로 항목을 누르게 했을 때는 창은 늘 보였고 앞으로 오는 것은 몇 번에 한 번이었다(실제 클릭은 사람 확인).

맥 켤 때 자동 실행(티켓 08, `src/main/loginItem.ts`)은 세 가지로 잇는다. 상태는 macOS 로그인 항목(`SMAppService.mainApp`)에 있고 앱 데이터가 아니다. 실행 취소 대상이 아니고 `data.json`에 들어가지 않는다.
- `getLoginItem()`: OS에서 읽은 `LoginItemStatus`(`'enabled' | 'not-registered' | 'requires-approval' | 'not-found'`, Electron `getLoginItemSettings().status`). 켜져 있는 것은 `enabled`뿐이다. 모르는 값이면 실패로 돌려준다.
- `setLoginItem(on)`: `setLoginItemSettings({ openAtLogin: on })`로 등록·해제하고 곧바로 다시 읽은 상태를 돌려준다. Electron은 등록 실패를 JS로 알리지 않고 로그(`Unable to set login item`)만 남기므로(조사 문서 3.1), 켜졌는지는 돌려받은 상태로만 판단한다. main은 보낸 쪽(`fromApp`)과 형식(`openAtLoginFrom`, 참·거짓만)을 확인한다.
- `openLoginItemsSettings()`: 시스템 설정의 로그인 항목 화면을 연다(`shell.openExternal('x-apple.systempreferences:com.apple.LoginItems-Settings.extension')`). Apple `SMAppService.openSystemSettingsLoginItems()`에 해당하는 API가 Electron에 없어서다. 주소의 근거: 시스템 설정 앱이 `x-apple.systempreferences` 스킴을 받고(Info.plist `CFBundleURLTypes`), 뒤의 이름은 `LoginItems.appex`의 번들 ID이며, macOS 시스템 라이브러리(dyld 공유 캐시)에도 같은 주소 글자가 있다. 화면이 주소를 정하지 않는다. 캡처 중에는 열지 않고 `[login-items-settings]` 로그만 남긴다.
- 개발 실행(`app.isPackaged`가 false)은 OS 로그인 항목을 읽지도 바꾸지도 않고 흉내 낸다(5장 `TASKER_LOGIN_ITEM`). 개발용 Electron.app(번들 ID `com.github.Electron`)을 등록하면 다른 Electron 프로젝트와 섞이기 때문이다.
- 자동 실행으로 켜질 때도 보통 실행과 같다(`whenReady`에서 창과 메뉴 막대 아이콘). 자동 실행인지 구분하지 않는다(`wasOpenedAtLogin`을 읽지 않는다).

내보내기와 가져오기(티켓 09)는 네 가지로 잇는다. 앱 화면이 데이터의 주인이라 흐름은 화면이 잇고(4장 `useExportImport`), main은 맥 저장·열기 창과 저장 모듈만 맡는다. **맥 파일 창에서 고른 경로는 main과 저장 모듈 밖으로 나가지 않는다**: 화면에 가는 것은 데이터와 결과뿐이고, 실패 이유에도 경로가 없다(2장).
- `onFileMenu(listener)`(main → 화면): 앱 메뉴 "파일"의 "내보내기…"·"가져오기…"(그 아래 구분선, "윈도우 닫기")를 고르면 `'export' | 'import'`. main이 창을 먼저 보이고 앱 화면 창에 보낸다(`showAndSend`, 숨긴 창이어도). 단축키는 없다.
- `exportData(data)`: 화면이 지금 데이터를 넘기면 main이 맥 저장 창(앱 창에 붙은 시트, 기본 이름 "Tasker 백업 YYYY-MM-DD.json", 단추 "내보내기", 폴더 만들기 허용, JSON 거름)을 띄우고 고른 곳에 `persistence.exportTo`로 쓴다. 취소하면 `'canceled'`.
- `openImportFile()`: main이 맥 열기 창(시트, 단추 "가져오기", JSON 거름)을 띄우고 고른 파일을 `persistence.readImport`로 읽어 데이터를 돌려준다. 취소하면 null, 못 읽으면 실패(이유). 이때는 아무것도 바꾸지 않는다.
- `importData(current, incoming)`: 확인 창에서 확인한 뒤. `persistence.importData`가 사본을 남기고 바꿔 저장한다. main 로그에 `[import] 가져오기 전 사본: <이름>`을 남긴다.
- 넷 다 보낸 쪽을 확인한다(`fromApp`, 맥 파일 창을 기다리는 둘은 같은 확인의 `fromAppAsync`). 화면에서 받는 데이터는 저장 모듈이 `isData`로 확인한다(`save`와 같다). 확인 창의 데이터는 main이 읽어 준 것을 화면이 되돌려 보내지만, 화면은 이미 `save`로 형식이 맞는 데이터를 쓸 수 있으므로 새 권한이 생기지 않는다. main은 가져오기 사이에 상태를 들고 있지 않다.

**보안 경계** (`src/main/security.ts`)
- preload 브리지는 창에 붙어 있어서, 창이 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있다. 그래서 창은 앱 화면(`isAppUrl`) 밖으로 이동하지 못한다(`will-navigate` 차단).
- 새 창은 만들지 않는다. 창은 하나이고, 닫으면 숨기며 다시 보일 때도 그 창을 쓴다(아래 "창 하나와 종료"). http·https 링크만 기본 브라우저로 연다(`setWindowOpenHandler` → `shell.openExternal`). 메모의 링크도 이 길로 간다.
- IPC 핸들러는 보낸 쪽(`senderFrame.url`)이 앱 화면인지 확인하고, 저장 모듈은 형식이 틀린 데이터를 쓰지 않는다(`isData`). 메뉴 막대 내용은 `menuBarViewFrom`이 아는 칸만 담아 새로 만든다. 메뉴를 안전하게 만드는 데 필요한 것만 본다: 묶음 배열, 묶음 종류는 아는 값(`'slipped'`·`'scheduled'`), 할 일의 id·제목은 문자열, 시각은 문자열 또는 null, 개수(`more`·`total`)는 0 이상 정수. 틀리면 버린다. 묶음 순서·개수 산술·시각 형식 같은 질의 결과의 속은 다시 확인하지 않는다. 질의가 바뀌었을 때 메뉴가 조용히 멈추지 않게 하려는 것이고, 시각은 메뉴 글자일 뿐이라 받은 글자 그대로 쓴다(2026-12-11 simplify, `security.test.ts`).
- 자동 실행 켜기·끄기는 `openAtLoginFrom`이 참·거짓만 받고, 로그인 항목 상태는 `loginItemStatusFrom`이 네 가지 값만 읽는다(OS가 준 값과 `TASKER_LOGIN_ITEM` 모두, `security.test.ts`).
- 내보내기·가져오기에서 고른 경로는 화면에 넘기지 않는다. 새 IPC의 결과는 데이터와 `'saved' | 'canceled'`, 실패 이유(오류 코드만)뿐이다. 맥 파일 창은 앱 화면 창이 아니라 이 경계와 부딪치지 않는다(새 창 없음).
- 화면은 불러오기·저장 실패를 알림으로 보여 준다. 저장 실패는 다음 저장이 성공하면 사라진다.

**창 하나와 종료** (`src/main/index.ts`, [ADR 0006](../adr/0006-closing-window-hides-instead-of-quitting.md))
- 앱 화면이 데이터의 유일한 주인이라 창을 없애지 않는다. 창을 닫으면(빨간 단추, ⌘W, 파일 > 윈도우 닫기) `close`를 막고 숨기기만 한다. 전체 화면이면 전체 화면을 먼저 끝내고 숨긴다. Dock 아이콘은 그대로다.
- Dock 아이콘을 누르거나 이미 실행 중인 Tasker를 다시 실행하면(`activate`) 숨긴 그 창을 보인다(`showWindow`). 캡처 실행(`TASKER_SHOT`)의 창은 `showWindow`가 보이지 않으므로(가드 한 곳) Dock·메뉴·메뉴 막대 어느 길로 불려도 숨긴 채로 찍힌다. 화면이 그대로 살아 있으므로 범위·상세 패널·입력 중이던 글자·실행 취소 이력이 그대로다.
- 종료 경로(⌘Q, 앱 메뉴 "Tasker 종료", Dock의 "종료", 로그아웃·시스템 종료, `app.quit()`)는 모두 `before-quit`을 먼저 보낸다. 그때부터 오는 `close`는 막지 않아 창이 실제로 닫히고, 화면의 `beforeunload`가 남은 저장을 `saveSync`로 끝낸다.
- `window-all-closed`에는 빈 리스너만 둔다(리스너가 없으면 Electron이 앱을 끝낸다). "창이 모두 닫히면 종료"는 없다.
- 창은 `backgroundThrottling: false`로 만든다. 숨긴 화면의 타이머가 늦춰지지 않아 1분마다 `today`를 다시 계산하고(메뉴 막대 아이콘이 자정 뒤에 바뀜), 묶음 저장도 제때 간다. 이 설정이 켜져 있으면 숨긴 화면의 `document.visibilityState`도 `visible`로 남는다.

Electron의 프로세스 경계를 넘기 위한 어댑터일 뿐이고, 동작은 없다. 저장은 **전체 스냅샷**을 보내는 방식이다. 혼자 쓰는 앱이라 데이터가 수천 건 수준이어서 충분하다.

## 4. 화면 상태 `src/renderer/src/app`

`useTasker()` → `{ data, today, dispatch, undo, redo, current, importData, problem, retrySave }`

- 상태는 `UndoHistory` 하나다(`data`는 그 안의 지금 데이터). 이력은 앱을 켜 둔 동안만 있고 저장하지 않는다.
- `dispatch`는 `record`로 명령을 적용해 이력에 남기고, 저장을 300ms 단위로 묶어서 보낸다. 앱을 끝낼 때 아직 보내지 않은 저장은 `beforeunload`에서 `saveSync`로 끝낸다. 규칙에 어긋나면 데이터를 바꾸지 않고 화면에 보여 줄 한국어 문구를 돌려준다. `undo`·`redo`의 결과도 같은 길로 저장한다.
- `useUndoRedo(undo, redo)`: ⌘Z·⇧⌘Z와 메뉴의 `onEdit`을 받는다. 글자를 고칠 수 있는 입력칸에 포커스가 있으면 그 칸의 글자만 실행 취소·다시 실행하고(`document.execCommand`), 확인창 같은 대화상자에 포커스가 있으면 아무것도 하지 않고, 그 밖에는 앱 데이터를 실행 취소·다시 실행한다. 키보드는 화면이 먼저 받아 처리하므로 메뉴 단축키가 다시 불리지 않는다. 한글 조합 중이거나 z로 읽히지 않는 키는 그대로 두어 메뉴 단축키가 받는다.
- `current()`는 방금 한 `dispatch`의 결과를 화면이 다시 그려지기 전에 본다. 삭제 안내와, 체크한 뒤 상세 패널을 다음 할 일로 옮기는 App이 쓴다.
- `importData(incoming)`(티켓 09): 가져오기 확인 뒤 부른다. 지금 데이터와 가져온 데이터를 main에 보내 사본을 남기고 바꿔 저장한 뒤, 불러올 때와 같은 `adopt(data)`로 받아들인다: 이력을 `startHistory`로 새로 시작하고 `purgeExpiredTrash`로 30일 지난 휴지통을 정리한다(정리로 바뀌었을 때만 다시 저장). 합치지 않고 실행 취소 이력에 넣지 않는다. 실패하면 아무것도 바꾸지 않고 이유를 돌려준다. 저장 실패 알림이 떠 있었으면 내린다(옛 데이터의 것이고, 가져온 데이터는 방금 저장됐다).
  - 300ms 묶음 저장과 순서가 꼬이지 않게: 기다리던 저장은 보내지 않는다(그 변경은 보내는 지금 데이터에 들어 있어 사본에 남는다. 가져오기가 실패하면 그때 보낸다). 이미 보낸 저장은 main이 이 요청보다 먼저 끝낸다(같은 창의 IPC는 보낸 순서로 오고, 저장 처리기는 기다리지 않고 끝난다). main의 답이 올 때까지(`replacing`) `commit`과 `saveNow`(알림의 [다시 저장] 포함)는 아무것도 하지 않는다: 그사이 오는 변경(메뉴 막대 아이콘의 체크, 날짜가 바뀔 때의 휴지통 정리)은 곧 통째로 바뀔 옛 데이터의 것이고, 이 요청 뒤에 옛 데이터가 저장되면 가져온 데이터를 덮기 때문이다. 그동안 `dispatch`는 적용하지 않고 "가져오는 중입니다. 끝난 뒤 다시 해 주세요."를 돌려주어 기존 오류 안내 길로 보인다(빠른 추가 입력칸의 오류 등, 메뉴 막대 체크는 App이 오류 안내 `menu-bar-check`로 띄운다). `undo`·`redo`는 아무것도 하지 않는다(가져온 뒤 이력을 새로 시작한다). main 호출이 예외로 끝나도 실패와 같이 다룬다(기다리던 저장을 다시 보내고 이유를 돌려준다).
- `useExportImport`(`app/useExportImport.tsx`, 티켓 09): 파일 메뉴의 흐름. App이 돌려받은 확인 창(Astryx `AlertDialog`)을 화면에 둔다.
  - 내보내기: `onFileMenu('export')`를 받은 그 순간의 `current()`(저장을 기다리던 변경 포함)를 `exportData`로 넘긴다. 저장하면 "백업 파일을 저장했습니다" 안내, 실패하면 "내보내지 못했습니다. <이유>." 오류 안내(토스트 `backup-file`, 오류는 저절로 내려가지 않는다).
  - 가져오기: `openImportFile`이 돌려준 데이터로 확인 창을 띄운다. 제목 "백업 파일의 데이터로 바꿀까요?", 설명은 통째로 바뀜 · 파일의 리스트·업무·할 일 수(`dataCounts`) · ⌘Z로 되돌릴 수 없음 · 지금 데이터는 데이터 폴더에 사본으로 남고 되돌리려면 그 사본을 다시 가져온다는 것. 단추는 "가져오기"(파괴 색)·"취소". 확인하면 창을 연 채 단추에 돌아가는 표시(`isActionLoading`)를 띄우고 `importData`를 부른다(그동안 Esc로 닫히지 않는다). 끝나면 성공·실패·예외 어느 쪽이든 돌아가는 표시를 끄고 확인 창을 닫으며(`finally`), 예외도 실패 안내로 보인다. 못 읽었거나 바꾸지 못했으면 "가져오지 못했습니다. <이유>. 지금 데이터는 그대로입니다." 오류 안내.
  - 가져온 뒤(App의 `onImported`): 메뉴 막대 아이콘의 "빠른 추가…"처럼 검색·설정 대화상자를 닫고 `setScope({ kind: 'today' })`(체크리스트 뷰, 오늘 범위, 상세 패널 닫힘). 안내 "가져왔습니다. 전 데이터는 데이터 폴더에 사본으로 남겼습니다." 메뉴 막대 아이콘은 데이터가 바뀌어 `useMenuBar`가 새 내용을 보내므로 따로 하지 않는다. 캘린더 걸러 보기(`hidden`)와 화면 설정은 앱 데이터가 아니라 그대로 둔다.
  - 하나씩만 한다: 저장·열기 창이나 확인 창이 떠 있는 동안 파일 메뉴를 다시 고르면 무시한다. 불러오기 전(불러오는 중·불러오기 실패)에도 무시한다(사본으로 남길 지금 데이터가 없다).
- `useTrash`: 업무·할 일 삭제를 확인창 없이 휴지통으로 보내고 화면 아래에 "삭제함 · [실행 취소]" 안내(Astryx `useToast`, `main.tsx`의 `ToastViewport`)를 띄운다. 안내의 실행 취소는 `undo` 한 단계다. 안내가 떠 있는 동안 데이터가 다시 바뀌면 안내를 내려, 그 실행 취소가 삭제 아닌 다른 변경을 실행 취소하지 않게 한다. 리스트 삭제는 v1 그대로 확인창이다.
- 상세 패널의 글자 칸(업무·할 일 이름, 메모, 할 일의 시각)은 `views/DetailPanel`의 `useDraft`로 고친다: 입력 중에는 칸의 초안만 바꾸고 나가거나 Enter일 때 한 번 반영한다(바뀐 값이 없으면 보내지 않음, 칸 하나를 고친 것이 실행 취소 한 단계). 거부되면(이름을 비움, 가져오는 중 등) 칸을 원래 값으로 되돌리고 "… 원래대로 되돌렸습니다." 안내를 띄운다. 초안은 ref에도 들어, 시각 칸(Astryx `TimeInput`)처럼 마지막 글자를 onChange로 넘긴 뒤 같은 이벤트 안에서 onBlur·Enter를 부르는 칸도 마지막 값을 반영한다(2026-12-11 simplify에서 시각 칸의 따로 된 초안 장치 `TimeField`를 합침).
- 상세 패널은 App이 `detail()`로 정한다. 지워진 항목이면 null이 되어 패널이 닫힌다. 패널이 연 반복 할 일을 체크해 다음 할 일이 생기면(`nextTaskOf`) 패널을 다음 할 일로 옮긴다. 상세 패널·체크리스트 줄·캘린더 어디서 체크해도 같고, 패널이 다른 할 일을 열고 있으면 그대로다. 그 뒤 실행 취소하면 다음 할 일이 사라져 패널이 닫힌다. 범위도 App이 `resolveScope()`로 정한다. 삭제나 실행 취소로 대상이 사라지면 App은 화면 상태도 오늘 범위·패널 닫힘으로 옮겨 둔다(다시 실행으로 되살아나도 떠난 화면으로 돌아가지 않는다).
- `today`는 창이 다시 포커스를 받을 때, 그리고 1분마다 새로 계산한다. 창이 숨은 동안에도 1분 타이머는 늦춰지지 않는다(3장 "창 하나와 종료"). 불러온 직후(`adopt`)와 `today`가 바뀔 때 `purgeExpiredTrash`로 30일 지난 휴지통 항목을 정리한다. 지금 데이터가 바뀌었을 때만 저장한다.
- 메뉴 막대 아이콘(`app/useMenuBar`, 티켓 07): 데이터나 `today`가 바뀔 때마다 `menuBar(data, today, KOREAN_HOLIDAYS)`를 계산해 `sendMenuBar`로 보낸다. 마지막으로 보낸 것과 JSON이 같으면 보내지 않는다. 창이 숨은 동안에도 1분 타이머가 `today`를 다시 계산하므로 자정이 지나면 메뉴와 숫자가 바뀐다.
  - 메뉴에서 온 체크(`onMenuBarCheck`)는 `task.toggle`에 `done: true`를 붙여 적용한다. 메뉴가 만들어진 뒤 창에서 이미 끝낸 할 일이면 도메인이 데이터를 그대로 두어(실행 취소 단계도 없음) 다시 열린 할 일로 되돌리지 않는다. 그사이 휴지통에 간 할 일(`not-found`)은 조용히 넘기고, 그 밖의 거부(가져오는 중 등)는 오류 안내 `menu-bar-check`를 띄운다(2026-12-11 simplify. 전에는 마지막으로 보낸 메뉴에 그 id가 있을 때만 넘겼다). 적용은 App의 `dispatchAndFollow`라 체크리스트에서 체크한 것과 같다: 실행 취소 한 단계, 반복 할 일이면 다음 할 일, 상세 패널이 그 할 일을 열고 있었으면 다음 할 일로 옮긴다.
  - "n개 더 보기"·"빠른 추가…"(`onMenuBarOpen`): 검색·설정 대화상자를 닫고 사이드바에서 오늘을 누른 것처럼(`setScope({ kind: 'today' })`: 체크리스트 뷰, 오늘 범위, 상세 패널 닫힘) 옮긴다. 지금 보던 범위와 상관없다. "빠른 추가…"는 이어서 빠른 추가 입력칸에 포커스를 둔다.
  - 빠른 추가 입력칸 포커스(`focusQuickAdd`): ⌘N과 "빠른 추가…"가 함께 쓴다. 요청 수를 상태로 두고 그려진 뒤의 effect에서 `quickAddRef`에 포커스를 준다. 범위가 바뀌면 입력칸이 새로 생기므로(`QuickAdd`의 `key`) 그려진 뒤에 줘야 새 입력칸에 간다.
- 설정 화면(`views/SettingsDialog`): ⌘,·앱 메뉴 "설정…"·왼쪽 막대의 톱니로 여는 앱 화면 안의 대화상자다. 구역은 위에서부터 "자동 실행", 구분선, "쉬는 날"이다. 열 때마다 구역을 새로 그린다. 쉬는 날 구역은 `daysOffYear`를 그리고 `dayOff.*` 명령을 보낸다. 바꾼 것이 그 안에 바로 보이므로 이 대화상자(`data-app-undo`)에서는 ⌘Z가 앱 데이터를 실행 취소한다(자동 실행 켜기 칸은 앱 데이터가 아니라서 ⌘Z와 상관없다).
  - 자동 실행 구역(`LoginItemSettings`, 티켓 08): "맥 켤 때 자동 실행" 켜기 칸(Astryx `Switch`) 하나와, 필요할 때 그 아래 안내(`Banner` + "로그인 항목 설정 열기" 버튼 → `openLoginItemsSettings`). 그려질 때(설정 화면을 열 때마다)와 창이 다시 포커스를 받을 때(시스템 설정에 다녀왔을 때) `getLoginItem`으로 읽는다. 누르면 칸을 누른 쪽으로 보이며 돌아가는 표시를 띄우고 `setLoginItem`이 돌려준 상태로 바꾼다(실패면 다시 읽는다). 읽는 중에는 칸을 누를 수 없다.
  - 무엇을 보일지는 `app/loginItem`의 순수 함수 `loginItemView(읽은 상태, 마지막으로 누른 것)`가 정한다(`loginItem.test.ts`). 마지막으로 누른 것은 OS에서 다시 읽은 상태가 그것과 맞으면 지운다(`lastTryAfterRead`: 켜기는 `enabled`·`requires-approval`, 끄기는 `not-registered`·`not-found`). 남겨 두면 나중에 시스템 설정에서 바꾸고 돌아와 다시 읽을 때 거짓 실패 안내가 뜬다(2026-12-11 코드 리뷰). 맞지 않거나 읽지 못했으면 그대로 두어 안내가 남는다. 칸은 `enabled`일 때만 켠다. 안내: 켰는데 켜지지 않음(`failedOn`, 직접 추가하는 법) / 승인 대기(`approve`, 누르지 않았어도 늘) / 껐는데 여전히 켜짐(`failedOff`, 직접 빼는 법) / 읽지 못함(`unreadable`). 경로 글자는 macOS 26 한국어 화면 이름("시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램", "로그인 시 열기")을 따른다.
  - 같은 파일의 `CAN_REGISTER_LOGIN_ITEM`(지금 `true`)이 "앱이 등록할 수 있는가" 분기 한 군데다. 설치본 실측에서 ad-hoc 서명으로 등록이 아예 안 되면 `false`로 바꾼다. 그러면 켜기 칸 없이 직접 추가하는 안내(`manual`, 승인 대기면 `approve`)만 남는다.
- 빠른 추가(`views/ChecklistView`의 `QuickAdd`): 입력하는 동안 `parseQuickAdd`로 읽어, 알아들은 것이 있으면 입력칸 바로 아래에 한 줄(`format.ts`의 `quickAddPreviewText`: "12월 14일 (월) 15:00 · 매주 월 · 이름: 리뷰", 업무는 "마감 12월 18일 (금) · 이름: 기획서")과 ✕를 보인다. ✕를 누르면 그 입력을 추가하거나 입력칸이 빌 때까지 읽지 않고 쓴 글자 그대로 보낸다(v2 명령). Enter·추가는 해석 결과를 빠른 추가 명령으로 넘기고, 업무의 마감은 문장 쪽이 마감 칸보다 앞선다. 미리보기는 늘 지금 입력칸 글자(조합 중인 글자 포함)로 읽는다. 조합 중간("내일까ㅈ")에 해석이 잠깐 바뀌어도 아래 줄 자리 지키기로 목록은 흔들리지 않는다(2026-12-11 사람 확인 뒤. 전에는 조합 중 입력으로는 다시 읽지 않아 마지막 글자가 늦게 보였다). Enter는 한 번에 추가 한 번이다(사용자 결정, 카카오톡·Slack처럼): TextInput의 `onEnter`(조합 중 keydown을 넘김) 대신 keydown·`compositionstart`·`compositionend`·글자 바뀜·`blur`를 모두 `app/quickAddEnter`의 `createQuickAddEnter()` 판정 하나에 넣고, 판정이 돌려준 글자(그 순간 입력칸 글자)로 추가한다. 조합 중인지는 `compositionstart`·`compositionend`로 직접 센다(keydown의 `isComposing`도 본다). 조합 중 Enter는 "추가할 것"만 표시하고 `compositionend`에서 확정된 글자로 추가하며, 그 바로 다음 이벤트가 Enter keydown(macOS Chromium의 keyCode 13)이면 같은 Enter라 버린다. 다른 이벤트가 먼저 오면 버리지 않는다(따라오는 keydown이 없는 순서에서 다음 Enter를 먹지 않게). 조합이 끝난 뒤의 Enter(조합 없음, Safari처럼 compositionend 뒤 keyCode 229)는 바로 추가한다. Enter인지는 `key`와 눌린 자리(`code`)로 본다. 비었거나 공백뿐이면 추가하지 않는다. 이벤트 순서 네 가지(① 조합 중 keydown → compositionend → keydown 13, ② compositionend → keydown 13, ③ 조합 중 keydown → compositionend, ④ 조합 없는 keydown 13)와 끼어드는 이벤트는 `quickAddEnter.test.ts`. 추가 단추는 지금 글자를 넘긴다. 한 입력에서 줄이 한 번 보이면 입력칸이 빌 때까지(또는 ✕까지) 줄 자리(`--size-element-sm` 높이)를 지켜, 말을 이어 쓰는 동안 줄이 사라져도 목록이 흔들리지 않는다. 상세 패널의 제목 고치기는 해석하지 않는다(`task.update` 그대로).
- 사이드바 태그 줄(`views/Sidebar`의 `TagRow`): 쉬는 동안은 범위·리스트 줄과 같은 모양(ListItem + 아이콘 + 끝의 `Count`)이라 개수가 같은 세로줄에 선다. 줄에 마우스가 있거나 줄 안에 키보드 포커스(`:focus-visible`)가 있거나 메뉴가 열려 있으면 `endContent`를 개수 대신 메뉴("…", `MoreMenu`) 하나로 바꿔 그린다. 둘 중 하나만 그려서 함께 보이는 때가 없고 전환 애니메이션이 없다(2026-12-11 사람 확인 뒤). 마우스·포커스는 `useHoverOrKeyboardFocusWithin`이 줄 요소의 DOM `mouseenter`·`mouseleave`·`focusin`·`focusout`으로 센다(CSS `:hover`와 안쪽 요소의 `:focus-visible` 기준). 마우스로 눌러 생긴 포커스는 세지 않아, 누른 뒤 포인터가 떠나면 개수로 돌아온다. 메뉴 목록은 List(`ul`) 바깥에 그려지는데 React의 마우스 들어옴·나감은 React 트리 기준이라, 메뉴로 옮겨 갔다 닫힌 뒤 줄을 떠난 것을 놓칠 수 있어서다. Astryx `useContainerReveal`은 투명도 전환으로 서서히 바뀌고 뒤집은 감추기가 포커스에 듣지 않아 쓰지 않는다. 메뉴 칸은 글자 한 줄 높이(`--spacing-5`)라 28px 버튼이 줄(28px)을 높이지 않는다. Tab으로 줄에 닿으면 메뉴가 생겨 다음 Tab으로 메뉴에 닿는다. 사이드바의 다른 줄에는 이런 메뉴가 없다(리스트 이름 바꾸기·삭제는 범위 머리글).
- 휴지통 범위: 줄마다 [복원]·[영구 삭제], 머리글에 [휴지통 비우기]. 영구 삭제와 휴지통 비우기만 확인창(`useConfirm`)을 띄운다.
- 캘린더 끌기(`views/CalendarView`): FullCalendar `eventDrop`·`eventResize`가 놓인 새 자리를 그대로 읽어 `project.move`·`task.move`·`project.update` 명령 하나로 보낸다(끌기 한 번 = 실행 취소 한 단계). 주·일 뷰에서 할 일을 시간 칸에 놓으면 `task.move`에 `inTimeSlot`을 붙이고, 30분 칸에 맞추는 것은 도메인이 한다(FullCalendar는 원래 시각에서 30분씩 옮긴다). 도메인이 거부하면 `info.revert()`로 원래 자리에 돌리고 안내를 띄운다. 끌 수 없는 일정(질의 결과의 `movable`이 false인 것, 앞으로의 반복 일정)은 일정의 `editable: false`, 업무를 시간 칸에 놓는 것은 `eventAllow`로 막는다. 칸 안 체크박스는 `onMouseDownCapture`로 끌기의 시작점에서 빼고, 막힌 mousedown은 `body`에서 다시 보내 "+n개 더보기" 팝오버(`tk-popover`)가 바깥 클릭으로 닫히게 한다.
- 앞으로의 반복 일정(`views/CalendarView`): FullCalendar `datesSet`이 알려 준 보이는 기간을 화면 상태로 두고 `calendar`에 넘긴다. 일정은 두 묶음(`eventSources`)으로 넘긴다: 업무·할 일은 데이터·걸러 보기·오늘이 그대로면 같은 배열로 남고, 날짜를 옮길 때는 앞으로의 반복 일정 묶음만 새로 만든다(FullCalendar는 바뀐 묶음만 다시 읽는다). 같은 날 안에서 할 일 뒤에 놓고, 흐리게(`tk-upcoming`) 체크박스 없이 그린다. 누르면 `taskId`의 상세 패널을 연다.
- 화면 설정(`app/uiPrefs`): 마지막에 본 캘린더의 월·주·일 뷰. 앱 데이터(`Data`)가 아니라서 실행 취소 대상이 아니고 `data.json`에 들어가지 않는다. 화면의 `localStorage`(Electron userData 폴더 안)에 둔다.
- 사이드바·상세 패널 폭(`app/usePanels`): 끌어서 바꾼 폭은 Astryx `useResizable`의 `autoSaveId`가 같은 `localStorage`에 둔다(`astryx-resizable:tasker.sidebar`·`astryx-resizable:tasker.detailPanel`). 사이드바를 접었는지는 `tasker.sidebarCollapsed`(uiPrefs). 좁은 창에서 가운데 칸 최소 폭(체크리스트 440, 캘린더 732, 타임라인 688)을 지키려고 사이드바를 잠시 숨기거나 상세 패널을 줄여 그리는 것(`app/panelLayout`)은 기억하지 않는다. 타임라인은 사이드바가 없어(`hasSidebar`) 상세 패널만 최소 폭(300)까지 줄인다. 왼쪽 막대의 사이드바 버튼도 타임라인에서는 없다. ⌘L(입력칸 밖)은 체크리스트 첫 줄로 포커스를 옮긴다.
- 타임라인 뷰(`views/TimelineView`, `views/timeline.css`, ADR 0005): `timeline` 질의 결과를 Astryx Stack·Text·Tooltip·ScrollableArea와 토큰으로 그린다(FullCalendar 없음). 왼쪽 막대에서 체크리스트·캘린더 다음, 검색 앞의 버튼으로 간다. 걸러 보기 사이드바는 없다.
  - 배치: 한 `ScrollableArea`(가로·세로) 안에 날짜 머리줄(달·날짜)과 줄들을 둔다. 머리줄은 위에, 왼쪽 업무 이름 칸(리스트 머리줄 포함, 240px)은 왼쪽에 `position: sticky`로 남는다. 이름 칸의 바탕은 앱 화면과 같은 `Canvas`다(앱은 배경을 칠하지 않는다). 하루 칸은 `--spacing-8`(32px)이고 확대·축소는 없다.
  - 날짜 ↔ 가로 위치는 `views/timelineScale`에만 있다: `timelineScale(range)`(칸 번호 `indexOf`·`dateAt`, 칸 수 `days`), `barCells`(시작 칸과 칸 수, 시작일이 없으면 마감 칸 하나), `cells`(칸 n개 → CSS `calc(var(--tk-tl-day) * n)`, 위치와 폭 모두), 끌기의 `daysMoved`(끈 px → 날 수, 반 칸을 넘으면 다음 날)와 `draggedPeriod`(끈 곳과 날 수 → 새 기간. 통째로 옮기기는 도메인 `shiftedPeriod`를 쓰고, 화면은 보이는 기간 안으로 자르기만 한다). 픽셀이 필요한 곳(처음 스크롤, 끌기)은 그려진 하루 칸 폭을 재어 칸 번호에 곱한다.
  - 처음 열 때(빈 안내에서 업무가 생길 때도) 오늘 앞 3일이 보이게 가로 스크롤한다. `ScrollableArea`는 크기를 잰 뒤에야 가로 스크롤을 켜서, 자리가 잡힐 때까지 몇 프레임 다시 해 본다. 머리글의 [오늘]도 같은 자리로 간다. 데이터가 바뀌어 보이는 기간의 첫날이 바뀌면 보던 날짜가 그 자리에 남게 스크롤을 옮긴다. 사용자가 스크롤한 자리는 그 밖에는 건드리지 않고, 기억하지도 않는다.
  - 칠하기: 주말·쉬는 날 칸은 흐리게(`--color-overlay-hover`, 캘린더 주말과 같다), 쉬는 날 숫자는 빨갛게, 공휴일 이름은 날짜 칸의 툴팁(그 칸은 키보드 포커스를 받고 이름을 `aria-label`로 붙인다). 오늘은 머리줄 숫자를 `--color-error` 동그라미에 넣고 같은 색 세로선을 오늘 칸 가운데에 긋는다. 달 경계에 세로선. 쌓임: 칠하기 → 막대 → 오늘 선 → 이름 칸 → 머리줄.
  - 막대: 리스트 색(`common.tsx` `hueVars`, 캘린더 막대와 같은 바탕·왼쪽 띠), 마감 쪽 끝에 진행률(n/m)과 D-n(D-3 이내 노랑, 마감 초과 빨강 — 캘린더 막대와 같다), 아래쪽 가는 선으로 완료 비율. 4칸보다 짧으면 글자를 막대 바로 오른쪽 바깥에 쓴다. 시작일 없는 업무는 마감 칸 가운데에 마름모 하나와 바깥 글자. 마감 초과 업무는 이름 칸 끝에도 빨간 D+n을 붙인다(오늘 앞 3일만 보이게 열어 그 막대가 왼쪽 밖에 있을 때가 많다). 막대에 마우스를 올리면 이름·기간·진행률·남은 기간 전체가 툴팁으로 보인다.
  - 업무 이름이나 막대를 누르면 업무 상세 패널(캘린더와 같은 패널)이 열리고, 그 줄의 이름 칸은 고른 줄 색, 막대는 강조 테두리로 표시한다. 키보드는 이름 칸 단추로 간다(막대는 `tabIndex=-1`, 줄마다 Tab이 한 번).
  - 끌기(티켓 05): 새 패키지 없이 포인터 이벤트로 직접 만든다. 막대를 누르면(`pointerdown`, 왼쪽 버튼만) `window`에서 `pointermove`·`pointerup`을 듣고, 5px(캘린더와 같은 문턱)을 넘게 움직여야 끌기다. 그보다 적게 움직이고 떼면 누르기(상세 패널)이고, 끈 뒤에 오는 click은 버린다(키보드 click은 그대로). 막대 안 양 끝의 좁은 띠(`.tk-tl-handle`, `data-edge` start·end)를 누르면 그 끝만, 그 밖은 통째로 옮긴다. 시작일 없는 업무(마름모)에는 끝 손잡이가 없다. 손잡이에 올리면 커서가 좌우 화살표, 막대에 올리면 양 끝에 가는 손잡이 모양이 보인다.
    - 끄는 동안 `TimelineView`가 끌기 하나(`{ id, edge, period }`)를 상태로 들고, 그 막대를 놓으면 될 기간 자리에 그린다(`barCells`로 다시 그리는 것과 같은 계산). 막대에는 진행률·D-n 대신 그 기간("12/24 ~ 1/3", `format.ts` `periodText`의 날짜만)을 쓰고, 놓으면 거부될 미리보기(도메인 `periodProblem`, 시작일이 마감보다 늦음)는 오류 색으로 그린다. 줄(`Lane`)은 `memo`이고 넘기는 값(줄, 시간축, 리스트 색 `hueVars` 묶음별 목록, 콜백 `useCallback`, App의 `select`·`dispatchAndFollow`)이 그대로라, 하루를 넘을 때마다 끄는 줄 하나만 다시 그린다. 날짜 머리줄(`DateHeader`)과 칠하기 층(`ShadeLayer`)도 `memo`라 다시 그리지 않는다(업무 400개 표본에서 하루를 넘는 다시 그리기가 약 25ms → 약 6ms). `window`의 끌기 리스너는 `AbortController` 하나로 묶어 끝날 때 한 번에 뗀다. 스크롤 상자에 `data-dragging`을 붙여 안쪽 요소가 포인터를 받지 않게 하고(커서 유지, 덮개 색·툴팁 없음) 글자 선택을 막는다. 끄는 중 스크롤한 만큼도 움직인 것으로 본다. 가장자리에서 저절로 스크롤하지는 않는다.
    - 놓으면 명령 하나로 적용한다: 통째로는 `project.move`(새 마감. 시작일을 같은 날수만큼 옮기는 것은 도메인), 오른쪽 끝은 `project.update`의 마감, 왼쪽 끝은 `project.update`의 시작일. 날짜가 그대로면 보내지 않는다. 끌기 한 번이 실행 취소 한 단계다. 보이는 기간 밖으로는 넘기지 않는다(칸 번호를 자름). 도메인이 거부하면(`start-after-due`) 미리보기만 지우므로 막대는 데이터 그대로의 원래 자리이고, 캘린더처럼 오류 안내(토스트 `timeline-drop`)를 띄운다. 미리보기 지우기와 명령 적용은 같은 이벤트 안이라 한 번에 다시 그린다. 창을 떠나거나(`blur`) `pointercancel`이면 놓지 않은 것으로 본다.
    - 키보드 끌기는 없다. 키보드로 날짜를 바꿀 때는 이름 칸으로 상세 패널을 연다(캘린더 끌기와 같다).
  - 진행 중인 업무가 없으면 빈 안내("진행 중인 업무가 없습니다")를 보이고 [오늘]은 없다.

## 5. 개발·캡처용 장치

화면을 자동으로 띄워 확인하려고 둔 장치다. **패키지 앱(`app.isPackaged`)에서는 읽지 않는다.**

| 환경 변수 | 하는 일 |
|---|---|
| `TASKER_DATA_DIR` | 데이터 폴더를 바꾼다(실제 데이터를 건드리지 않고 테스트할 때). Chromium 저장소(`localStorage`의 화면 설정 등)도 그 안 `chromium/`으로 옮긴다 |
| `TASKER_STATE` | 첫 화면 상태(JSON). main이 `?state=`로 화면에 넘긴다. 예: `{"view":"timeline"}`(타임라인 뷰), `{"view":"calendar"}` |
| `TASKER_SHOT` | 화면을 PNG로 한 번 찍고 종료한다(`app.quit()`이라 창을 숨기지 않고 실제로 닫는다). 찍는 동안 Dock 아이콘을 눌러도 창을 보이지 않는다. 메뉴 막대 아이콘은 만들지 않는다 |
| `TASKER_SCRIPT` | 찍기 전에 화면에서 실행할 스크립트(클릭·입력 테스트용). 스크립트가 실패하면 찍지 않고 `[capture] 실패` 로그를 남기고 끝난다 |
| `TASKER_HIDDEN` | `1`이면 창을 보이지 않고 메뉴 막대 아이콘을 만들지 않는다. 사용자 브라우저와 시스템 설정도 열지 않고 로그만 남긴다(캡처 실행 `TASKER_SHOT`도 같다). 확인 스킬 `.claude/skills/verify-tasker`가 이것으로 켜고 DevTools로 입력을 보낸다 |
| `TASKER_THEME` | `dark` 또는 `light`로 테마를 고정한다(다크 모드 확인용) |
| `TASKER_LOGIN_ITEM` | 개발 실행의 자동 실행 흉내에서, 켰을 때 OS가 돌려줄 상태: `enabled`(켜짐) · `requires-approval`(승인 필요) · `not-registered`(실패: 그대로 꺼짐) · `not-found`(실패). 없거나 모르는 값이면 `enabled`. 처음과 끈 뒤는 늘 `not-registered`이고 상태는 그 실행 동안만 기억한다. 개발 실행은 이 값과 상관없이 OS 로그인 항목을 건드리지 않는다 |
| `TASKER_FILE_DIALOG` | 내보내기·가져오기에서 맥 저장·열기 창을 띄우지 않고 이 경로를 고른 것으로 본다(두 창 모두 같은 값). 빈 값이면 취소한 것으로 본다. 부를 때마다 읽으므로 개발 실행 중에 inspector로 `process.env`를 바꿔 다른 파일을 고를 수 있다. 맥 파일 창은 이 셸에서 누를 수 없어서 둔다(티켓 09) |
| `TASKER_MENU` | 캡처 실행(`TASKER_SHOT`)에서 찍기 전, `TASKER_SCRIPT`보다 먼저 앱 메뉴에서 이 이름의 항목을 찾아 누르고 0.8초 기다린다(예: `가져오기…`). 화면 스크립트로는 앱 메뉴를 누를 수 없어서 둔다. `role` 항목은 JS에서 눌러도 동작하지 않는다(티켓 06) |
| `ELECTRON_RENDERER_URL` | electron-vite 개발 서버 주소. 이것도 패키지 앱에서는 읽지 않는다 |

캡처 중(`TASKER_SHOT`)에는 외부 브라우저를 열지 않고 막은 주소를 로그로만 남기고, `TASKER_SCRIPT`의 반환값을 `[script-result]` 로그로 남긴다.

예: 가져오기 확인 창 캡처는 `TASKER_MENU='가져오기…' TASKER_FILE_DIALOG=<백업 파일> scripts/capture/shot.sh 09-import-confirm-light '{}'`. 사본을 못 만드는 경우는 `CHMOD_RO=1`(데이터 폴더 읽기 전용)을 더한다.

## 일부러 두지 않은 seam

- **저장소 인터페이스와 어댑터 여러 개**: 저장 방식은 JSON 파일 하나뿐이다. 어댑터가 하나뿐인 seam은 가정에 불과해서 만들지 않는다. SQLite로 바꿀 때는 `main/persistence` 안만 바꾸면 된다(ADR 0001).
- **화면 상태 라이브러리**: 상태는 실행 취소 이력(`UndoHistory`, 지금 `Data`를 품음) 하나와 `dispatch`가 전부라서 React 기본 기능으로 충분하다.
