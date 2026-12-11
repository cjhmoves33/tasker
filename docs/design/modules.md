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
│  scopeView / sidebar / calendar / timeline           │  │             │
│  search / detail                                     │  └──────┬──────┘
└──────────────────────────────────────────────────────┘         │
                                                       ┌─────────▼─────────┐
                                                       │ main/persistence  │
                                                       │ load() / save()   │
                                                       │ 원자적 쓰기, 백업 │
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
| `search(data, query, today, holidays)` | 제목과 메모, 할 일에 붙은 태그 이름 검색 |
| `detail(data, ref, today, holidays)` | 상세 패널에 보여줄 업무 또는 할 일. 휴지통에 있으면 null이다. 할 일이면 옮길 수 있는 업무 목록(`projectOptions`)과 붙일 수 있는 태그(`tagOptions`, 이름 순. 태그가 바뀌지 않으면 같은 배열), 반복 규칙을 정할 수 없는 이유(`recurBlockedBy`: `task.recur`가 거부할 오류 코드, 정할 수 있으면 null)도 준다 |
| `nextTaskOf(before, after, id)` | 반복 할 일 `id`를 체크해(`task.toggle`) 새로 생긴 다음 할 일의 id. `after`는 `before`에 그 체크 하나를 적용한 결과다. 다음 할 일이 생기지 않았으면(반복이 없음, 끝나는 날을 넘음, 체크를 풂) null. 데이터에 둘을 잇는 칸이 없어 체크 전후를 견준다 |
| `parseQuickAdd(text, scope, today)` | 빠른 추가 문장 해석(spec-v3 "도메인: 빠른 추가 문장 해석"). 범위가 할 일을 만들면 `{ creates: 'task', title, scheduled, time, recurrence, matched }`, 업무를 만들면 `{ creates: 'project', title, due, matched }`이고, 입력창이 없는 범위는 null이다. 업무 범위는 날짜 말만 마감으로 읽고 시각·반복 말은 제목에 남긴다. `matched`는 알아들은 말(붙은 조사 포함)의 문장 속 위치, `title`은 그 부분을 빼고 공백을 정리한 뒤 앞뒤에 남은 쉼표를 지운 것이다(가운데 쉼표는 그대로). 읽은 말이 없거나 빼니 제목이 비면 쓴 글자 그대로가 제목이고 값은 모두 null이다. 매월 반복은 문장에 쓴 날짜(`monthDay`)를 함께 준다(첫 예정일이 그 날짜가 아닐 수 있다). 결과의 반복은 `RecurrenceInput` 모양이라 빠른 추가 명령에 그대로 넘기고, `monthDay`가 반복 규칙의 기준 날짜가 된다. 화면의 미리보기 줄과 빠른 추가 명령이 이 결과를 같이 쓴다. 규칙은 내부 모듈 `quickAddSentence.ts`의 정규식 목록이고, 날짜 계산은 date-fns로 한다 |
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
- 명령 종류: 리스트·업무·할 일의 생성/수정/삭제(업무·할 일은 휴지통으로), 업무·할 일 복원(`project.restore`, `task.restore`), 업무 완료/되돌리기, 할 일 체크, 빠른 추가(`quickAdd`: 범위에 따라 무엇을 만들지 도메인이 정한다. 문장 해석 결과를 받는다: 할 일이면 `scheduled`·`time`·`recurrence`, 업무면 `due`. 받은 예정일이 없으면 범위의 기본값(오늘·다음 7일은 오늘)이고, 값이 하나도 없으면(null이거나 없음) v2와 같다. 반복이 있으면 같은 명령 안에서 `task.recur`와 같은 검사(예정일이 있어야 함 등)로 규칙까지 정해 실행 취소 한 단계다. 거부되면 할 일도 만들지 않는다), 태그 붙이기(`task.tag`: 이름으로, 없으면 새로 만든다)/떼기(`task.untag`), 태그 이름 바꾸기/지우기(`tag.rename`, `tag.delete`), 반복 규칙 정하기/없애기(`task.recur`), 영구 삭제(`task.purge`, `project.purge`: 휴지통에 있는 것만), 휴지통 비우기(`trash.empty`), 쉬는 날 직접 더하기·빼기·취소(`dayOff.add`·`dayOff.remove`·`dayOff.cancel`: 한 날짜는 `daysOff.added`와 `.removed` 가운데 한쪽에만 두고, 공휴일인지는 보지 않는다), 캘린더 끌기(`project.move`: 마감을 옮기고 시작일이 있으면 같은 날수만큼 옮긴다, `task.move`: 예정일과 시각을 놓은 자리로. 주·일 뷰의 시간 칸에 놓았다는 표시(`inTimeSlot`)가 있으면 시각을 그 시각이 든 30분 칸의 시작으로 맞춘다(09:45 → 09:30). 이 둘은 완료한 것을 `not-movable`로 거부한다. 업무 막대 끝 조절은 `project.update`의 마감이다). 영구 삭제와 휴지통 비우기는 사람의 조작이라 보통 명령처럼 실행 취소 한 단계다. 태그 이름은 대소문자 없이 견준다.
- 휴지통: 업무·할 일 삭제는 데이터에서 빼지 않고 `deletedAt`(업무와 함께면 `deletedWithProject`도)을 붙인다. 질의는 색인의 휴지통 밖 목록(`indexOf(data).tasks`·`.projects`, `projectOf`)만 보고, 휴지통 범위만 `data`를 그대로 본다. 새 질의(캘린더의 앞으로의 반복 일정 등)도 이 목록에서 시작한다. 명령은 휴지통의 항목을 없는 것으로 본다(`not-found`): 복원 말고는 바꿀 수 없고, 휴지통의 업무에는 할 일을 넣을 수 없다. 복원은 지금 데이터에 맞춰 자리를 정한다(업무가 휴지통에 있거나 없으면 기본함, 완료된 업무로 돌아가는 할 일은 업무 완료가 했을 대로 완료하고 반복 규칙을 버린다). 업무 완료는 휴지통의 할 일을 건드리지 않는다. 업무를 영구 삭제하면 함께 지운 할 일도 없어지고, 그 전에 따로 지운 할 일은 남아 업무가 비워진다(`projectId: null`, 복원하면 기본함).
- 반복: 반복 규칙은 예정일이 있는 열린 할 일 하나만 가진다. 끌어서(`task.move`) 예정일을 옮기면 n일·n주·n개월·n년마다를 세는 구간이 옮긴 날부터가 된다. 매주의 요일과 매월·매년의 기준 날짜는 규칙에 남은 값 그대로다(상세 패널에서 예정일을 고칠 때와 같다). 매월의 날짜와 매년의 월·일은 `task.recur`가 예정일에서 정하고, 같은 종류로 고칠 때는 그대로 둔다. 매월은 넣은 날짜(`RecurrenceInput`의 `monthDay`, 1~31. 빠른 추가 문장의 "매월 D일")가 있으면 예정일 대신 그 날짜가 기준이다. 그래서 11월에 쓴 "매월 31일"은 11/30에 시작해 12/31로 이어진다. 반복 할 일을 체크하는 `task.toggle` 하나가 완료, 다음 할 일 만들기, 규칙 옮기기를 함께 해서 실행 취소 한 단계가 된다. 다음 할 일은 메모도 이어받되, 목록 기호(`-`·`*`·`+`) 바로 뒤의 체크한 상자(`[x]`·`[X]`)를 빈 상자로 바꾼다(번호 목록·본문 속 `[x]`는 그대로). 완료한 할 일의 메모는 그대로다. 다음 예정일 계산은 내부 모듈 `recurrence.ts`에 있다. 완료할 때 생길 다음 예정일(`nextScheduled`: 지금 예정일과 오늘 중 늦은 날 다음)은 완료와 캘린더의 앞으로의 반복 일정이 함께 써서, 미리 보인 날짜와 실제로 생기는 날짜가 같다. 그다음 날짜는 `nextOccurrence`로 차례로 구한다.

**왜 이 모양인가**
- **변경 입구를 하나로**: 변경이 `apply` 하나로만 들어오므로 규칙이 한곳에 모인다. "업무를 완료하면 남은 할 일도 완료", "리스트를 지우면 업무는 미분류로" 같은 규칙이 여기에 해당한다.
- **화면은 계산하지 않는다**: 화면은 질의 결과를 그리기만 한다. D-n, 밀린 할 일, 정렬 같은 계산이 화면 곳곳에 흩어지지 않는다.
- **테스트도 같은 인터페이스로**: 도메인 테스트는 `apply`와 질의 함수만 호출해서 확인한다. 내부 함수를 직접 부르지 않는다.

## 2. 저장 모듈 `src/main/persistence`

| 함수 | 하는 일 |
|---|---|
| `createPersistence({ dir, now })` | 저장소를 연다. `{ load, save }`를 돌려준다 |
| `load()` | `Data`를 읽는다. 파일이 없으면 빈 `Data`를 돌려준다. 파일이 깨졌으면 깨진 파일을 옆으로 치워 두고 가장 최근의 온전한 백업을 읽는다. 읽은 백업은 바로 `data.json`으로 써 두어, 저장 없이 꺼도 다음에 같은 데이터로 연다 |
| `save(data)` | 임시 파일에 쓴 뒤 이름을 바꾼다. 그날 첫 저장이면 그 전 파일을 `backups/data-YYYY-MM-DD.json`으로 복사하고, 7일치만 남긴다 |

- 파일 위치: `dir`은 main이 넘겨준다. 실제 값은 Electron의 `app.getPath('userData')`로 `~/Library/Application Support/Tasker`다.
- `Data`에는 `version` 필드가 있다. 읽을 때 버전을 확인하고, 형식이 바뀌면 이 모듈 안에서 옮긴다.
- 지금 형식은 버전 2다. 버전 1 파일(가장 최근 백업 포함)을 읽으면 v2에서 더한 자리를 기본값으로 채워 돌려주고, 옮기기 전 파일을 `data.v1.json`으로 복사해 둔다. 사본이 이미 있으면 처음 사본을 그대로 둔다. 사본을 못 만들면 불러오기를 실패로 돌린다(안전망 없이 옮기지 않는다).
- 온전한 버전 1 `data.json`은 켜기만 해서는 고쳐 쓰지 않는다. 첫 저장 때 버전 2 파일이 된다. 저장할 때의 형식 검사(`isData`)는 버전 2만 통과시킨다.
- 테스트는 임시 폴더에 진짜 파일을 만들어서 한다. fs를 흉내 내지 않는다.

## 3. 브리지 `src/preload`

`window.tasker = { load(): Promise<IpcResult<Data>>, save(data): Promise<IpcResult>, saveSync(data): IpcResult, onEdit(listener): () => void, onOpenSettings(listener): () => void }`

`IpcResult`는 `{ ok: true, value? } | { ok: false, reason }`이다. main은 실패를 예외로 던지지 않고 이유를 담아 돌려준다.

`saveSync`는 창이 닫힐 때 아직 보내지 않은 저장을 끝내는 용도다. 실패해도 반드시 `false`를 돌려줘서 화면이 멈추지 않는다.

`onEdit`은 메뉴 막대 "편집"의 실행 취소·다시 실행을 화면에 알린다. main은 기본 역할(`role: 'undo'`, 입력칸의 글자만 다룸) 대신 자기 메뉴 항목(⌘Z·⇧⌘Z)을 두고, 고르면 포커스된 창에 `'undo' | 'redo'`를 보낸다. 글자와 앱 데이터 중 무엇을 실행 취소할지는 화면이 정한다. 붙어 있는 개발자 도구에 포커스가 있으면 화면에 보내지 않고 그 안의 글자만 다룬다.

`onOpenSettings`는 앱 메뉴의 "설정…"(⌘,)을 화면에 알린다. main은 포커스된 창에 알리기만 하고, 화면이 그 안에 설정 화면을 띄운다(새 창 없음).

**보안 경계** (`src/main/security.ts`)
- preload 브리지는 창에 붙어 있어서, 창이 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있다. 그래서 창은 앱 화면(`isAppUrl`) 밖으로 이동하지 못한다(`will-navigate` 차단).
- 새 창은 만들지 않는다. http·https 링크만 기본 브라우저로 연다(`setWindowOpenHandler` → `shell.openExternal`). 메모의 링크도 이 길로 간다.
- IPC 핸들러는 보낸 쪽(`senderFrame.url`)이 앱 화면인지 확인하고, 저장 모듈은 형식이 틀린 데이터를 쓰지 않는다(`isData`).
- 화면은 불러오기·저장 실패를 알림으로 보여 준다. 저장 실패는 다음 저장이 성공하면 사라진다.

Electron의 프로세스 경계를 넘기 위한 어댑터일 뿐이고, 동작은 없다. 저장은 **전체 스냅샷**을 보내는 방식이다. 혼자 쓰는 앱이라 데이터가 수천 건 수준이어서 충분하다.

## 4. 화면 상태 `src/renderer/src/app`

`useTasker()` → `{ data, today, dispatch, undo, redo, current, problem, retrySave }`

- 상태는 `UndoHistory` 하나다(`data`는 그 안의 지금 데이터). 이력은 앱을 켜 둔 동안만 있고 저장하지 않는다.
- `dispatch`는 `record`로 명령을 적용해 이력에 남기고, 저장을 300ms 단위로 묶어서 보낸다. 규칙에 어긋나면 데이터를 바꾸지 않고 화면에 보여 줄 한국어 문구를 돌려준다. `undo`·`redo`의 결과도 같은 길로 저장한다.
- `useUndoRedo(undo, redo)`: ⌘Z·⇧⌘Z와 메뉴의 `onEdit`을 받는다. 글자를 고칠 수 있는 입력칸에 포커스가 있으면 그 칸의 글자만 실행 취소·다시 실행하고(`document.execCommand`), 확인창 같은 대화상자에 포커스가 있으면 아무것도 하지 않고, 그 밖에는 앱 데이터를 실행 취소·다시 실행한다. 키보드는 화면이 먼저 받아 처리하므로 메뉴 단축키가 다시 불리지 않는다. 한글 조합 중이거나 z로 읽히지 않는 키는 그대로 두어 메뉴 단축키가 받는다.
- `current()`는 방금 한 `dispatch`의 결과를 화면이 다시 그려지기 전에 본다. 삭제 안내와, 체크한 뒤 상세 패널을 다음 할 일로 옮기는 App이 쓴다.
- `useTrash`: 업무·할 일 삭제를 확인창 없이 휴지통으로 보내고 화면 아래에 "삭제함 · [실행 취소]" 안내(Astryx `useToast`, `main.tsx`의 `ToastViewport`)를 띄운다. 안내의 실행 취소는 `undo` 한 단계다. 안내가 떠 있는 동안 데이터가 다시 바뀌면 안내를 내려, 그 실행 취소가 삭제 아닌 다른 변경을 실행 취소하지 않게 한다. 리스트 삭제는 v1 그대로 확인창이다.
- 상세 패널은 App이 `detail()`로 정한다. 지워진 항목이면 null이 되어 패널이 닫힌다. 패널이 연 반복 할 일을 체크해 다음 할 일이 생기면(`nextTaskOf`) 패널을 다음 할 일로 옮긴다. 상세 패널·체크리스트 줄·캘린더 어디서 체크해도 같고, 패널이 다른 할 일을 열고 있으면 그대로다. 그 뒤 실행 취소하면 다음 할 일이 사라져 패널이 닫힌다. 범위도 App이 `resolveScope()`로 정한다. 삭제나 실행 취소로 대상이 사라지면 App은 화면 상태도 오늘 범위·패널 닫힘으로 옮겨 둔다(다시 실행으로 되살아나도 떠난 화면으로 돌아가지 않는다).
- `today`는 창이 다시 포커스를 받을 때, 그리고 1분마다 새로 계산한다. 불러온 직후와 `today`가 바뀔 때 `purgeExpiredTrash`로 30일 지난 휴지통 항목을 정리한다. 지금 데이터가 바뀌었을 때만 저장한다.
- 설정 화면(`views/SettingsDialog`): ⌘,·앱 메뉴 "설정…"·왼쪽 막대의 톱니로 여는 앱 화면 안의 대화상자다. 지금은 "쉬는 날" 하나로, `daysOffYear`를 그리고 `dayOff.*` 명령을 보낸다. 바꾼 것이 그 안에 바로 보이므로 이 대화상자(`data-app-undo`)에서는 ⌘Z가 앱 데이터를 실행 취소한다.
- 빠른 추가(`views/ChecklistView`의 `QuickAdd`): 입력하는 동안 `parseQuickAdd`로 읽어, 알아들은 것이 있으면 입력칸 바로 아래에 한 줄(`format.ts`의 `quickAddPreviewText`: "12월 14일 (월) 15:00 · 매주 월 · 제목: 리뷰", 업무는 "마감 12월 18일 (금) · 제목: 기획서")과 ✕를 보인다. ✕를 누르면 그 입력을 추가하거나 입력칸이 빌 때까지 읽지 않고 쓴 글자 그대로 보낸다(v2 명령). Enter·추가는 해석 결과를 빠른 추가 명령으로 넘기고, 업무의 마감은 문장 쪽이 마감 칸보다 앞선다. 미리보기는 한글 조합 중에는 바꾸지 않고(`compositionend`나 조합 아닌 입력에서 다시 읽음), 조합 중 Enter는 TextInput이 넘기지 않는다. 한 입력에서 줄이 한 번 보이면 입력칸이 빌 때까지(또는 ✕까지) 줄 자리(`--size-element-sm` 높이)를 지켜, 말을 이어 쓰는 동안 줄이 사라져도 목록이 흔들리지 않는다. 상세 패널의 제목 고치기는 해석하지 않는다(`task.update` 그대로).
- 휴지통 범위: 줄마다 [복원]·[영구 삭제], 머리글에 [휴지통 비우기]. 영구 삭제와 휴지통 비우기만 확인창(`useConfirm`)을 띄운다.
- 캘린더 끌기(`views/CalendarView`): FullCalendar `eventDrop`·`eventResize`가 놓인 새 자리를 그대로 읽어 `project.move`·`task.move`·`project.update` 명령 하나로 보낸다(끌기 한 번 = 실행 취소 한 단계). 주·일 뷰에서 할 일을 시간 칸에 놓으면 `task.move`에 `inTimeSlot`을 붙이고, 30분 칸에 맞추는 것은 도메인이 한다(FullCalendar는 원래 시각에서 30분씩 옮긴다). 도메인이 거부하면 `info.revert()`로 원래 자리에 돌리고 안내를 띄운다. 끌 수 없는 일정(질의 결과의 `movable`이 false인 것, 앞으로의 반복 일정)은 일정의 `editable: false`, 업무를 시간 칸에 놓는 것은 `eventAllow`로 막는다. 칸 안 체크박스는 `onMouseDownCapture`로 끌기의 시작점에서 빼고, 막힌 mousedown은 `body`에서 다시 보내 "+n개 더보기" 팝오버(`tk-popover`)가 바깥 클릭으로 닫히게 한다.
- 앞으로의 반복 일정(`views/CalendarView`): FullCalendar `datesSet`이 알려 준 보이는 기간을 화면 상태로 두고 `calendar`에 넘긴다. 일정은 두 묶음(`eventSources`)으로 넘긴다: 업무·할 일은 데이터·걸러 보기·오늘이 그대로면 같은 배열로 남고, 날짜를 옮길 때는 앞으로의 반복 일정 묶음만 새로 만든다(FullCalendar는 바뀐 묶음만 다시 읽는다). 같은 날 안에서 할 일 뒤에 놓고, 흐리게(`tk-upcoming`) 체크박스 없이 그린다. 누르면 `taskId`의 상세 패널을 연다.
- 화면 설정(`app/uiPrefs`): 마지막에 본 캘린더의 월·주·일 뷰. 앱 데이터(`Data`)가 아니라서 실행 취소 대상이 아니고 `data.json`에 들어가지 않는다. 화면의 `localStorage`(Electron userData 폴더 안)에 둔다.
- 사이드바·상세 패널 폭(`app/usePanels`): 끌어서 바꾼 폭은 Astryx `useResizable`의 `autoSaveId`가 같은 `localStorage`에 둔다(`astryx-resizable:tasker.sidebar`·`astryx-resizable:tasker.detailPanel`). 사이드바를 접었는지는 `tasker.sidebarCollapsed`(uiPrefs). 좁은 창에서 가운데 칸 최소 폭(체크리스트 440, 캘린더 732, 타임라인 688)을 지키려고 사이드바를 잠시 숨기거나 상세 패널을 줄여 그리는 것(`app/panelLayout`)은 기억하지 않는다. 타임라인은 사이드바가 없어(`hasSidebar`) 상세 패널만 최소 폭(300)까지 줄인다. 왼쪽 막대의 사이드바 버튼도 타임라인에서는 없다. ⌘L(입력칸 밖)은 체크리스트 첫 줄로 포커스를 옮긴다.
- 타임라인 뷰(`views/TimelineView`, `views/timeline.css`, ADR 0005): `timeline` 질의 결과를 Astryx Stack·Text·Tooltip·ScrollableArea와 토큰으로 그린다(FullCalendar 없음). 왼쪽 막대에서 체크리스트·캘린더 다음, 검색 앞의 버튼으로 간다. 걸러 보기 사이드바는 없다.
  - 배치: 한 `ScrollableArea`(가로·세로) 안에 날짜 머리줄(달·날짜)과 줄들을 둔다. 머리줄은 위에, 왼쪽 업무 이름 칸(리스트 머리줄 포함, 240px)은 왼쪽에 `position: sticky`로 남는다. 이름 칸의 바탕은 앱 화면과 같은 `Canvas`다(앱은 배경을 칠하지 않는다). 하루 칸은 `--spacing-8`(32px)이고 확대·축소는 없다.
  - 날짜 ↔ 가로 위치는 `views/timelineScale`에만 있다: `timelineScale(range)`(칸 번호 `indexOf`·`dateAt`, 칸 수 `days`), `barCells`(시작 칸과 칸 수, 시작일이 없으면 마감 칸 하나), `cellOffset`·`cellSpan`(칸 번호 → CSS `calc(var(--tk-tl-day) * n)`), `offsetPx`(칸 번호 → px, 그려진 하루 칸 폭을 재서 넘김). 티켓 05의 끌기는 px → 날짜(하루 단위로 붙이기)를 이 파일에 더한다.
  - 처음 열 때(빈 안내에서 업무가 생길 때도) 오늘 앞 3일이 보이게 가로 스크롤한다. `ScrollableArea`는 크기를 잰 뒤에야 가로 스크롤을 켜서, 자리가 잡힐 때까지 몇 프레임 다시 해 본다. 머리글의 [오늘]도 같은 자리로 간다. 데이터가 바뀌어 보이는 기간의 첫날이 바뀌면 보던 날짜가 그 자리에 남게 스크롤을 옮긴다. 사용자가 스크롤한 자리는 그 밖에는 건드리지 않고, 기억하지도 않는다.
  - 칠하기: 주말·쉬는 날 칸은 흐리게(`--color-overlay-hover`, 캘린더 주말과 같다), 쉬는 날 숫자는 빨갛게, 공휴일 이름은 날짜 칸의 툴팁(그 칸은 키보드 포커스를 받고 이름을 `aria-label`로 붙인다). 오늘은 머리줄 숫자를 `--color-error` 동그라미에 넣고 같은 색 세로선을 오늘 칸 가운데에 긋는다. 달 경계에 세로선. 쌓임: 칠하기 → 막대 → 오늘 선 → 이름 칸 → 머리줄.
  - 막대: 리스트 색(`common.tsx` `hueVars`, 캘린더 막대와 같은 바탕·왼쪽 띠), 마감 쪽 끝에 진행률(n/m)과 D-n(D-3 이내 노랑, 마감 초과 빨강 — 캘린더 막대와 같다), 아래쪽 가는 선으로 완료 비율. 4칸보다 짧으면 글자를 막대 바로 오른쪽 바깥에 쓴다. 시작일 없는 업무는 마감 칸 가운데에 마름모 하나와 바깥 글자. 마감 초과 업무는 이름 칸 끝에도 빨간 D+n을 붙인다(오늘 앞 3일만 보이게 열어 그 막대가 왼쪽 밖에 있을 때가 많다). 막대에 마우스를 올리면 이름·기간·진행률·남은 기간 전체가 툴팁으로 보인다.
  - 업무 이름이나 막대를 누르면 업무 상세 패널(캘린더와 같은 패널)이 열리고, 그 줄의 이름 칸은 고른 줄 색, 막대는 강조 테두리로 표시한다. 키보드는 이름 칸 단추로 간다(막대는 `tabIndex=-1`, 줄마다 Tab이 한 번).
  - 진행 중인 업무가 없으면 빈 안내("진행 중인 업무가 없습니다")를 보이고 [오늘]은 없다.

## 5. 개발·캡처용 장치

화면을 자동으로 띄워 확인하려고 둔 장치다. **패키지 앱(`app.isPackaged`)에서는 읽지 않는다.**

| 환경 변수 | 하는 일 |
|---|---|
| `TASKER_DATA_DIR` | 데이터 폴더를 바꾼다(실제 데이터를 건드리지 않고 테스트할 때). Chromium 저장소(`localStorage`의 화면 설정 등)도 그 안 `chromium/`으로 옮긴다 |
| `TASKER_STATE` | 첫 화면 상태(JSON). main이 `?state=`로 화면에 넘긴다. 예: `{"view":"timeline"}`(타임라인 뷰), `{"view":"calendar"}` |
| `TASKER_SHOT` | 화면을 PNG로 한 번 찍고 종료한다 |
| `TASKER_SCRIPT` | 찍기 전에 화면에서 실행할 스크립트(클릭·입력 테스트용) |
| `TASKER_THEME` | `dark` 또는 `light`로 테마를 고정한다(다크 모드 확인용) |
| `ELECTRON_RENDERER_URL` | electron-vite 개발 서버 주소. 이것도 패키지 앱에서는 읽지 않는다 |

캡처 중(`TASKER_SHOT`)에는 외부 브라우저를 열지 않고 막은 주소를 로그로만 남기고, `TASKER_SCRIPT`의 반환값을 `[script-result]` 로그로 남긴다.

## 일부러 두지 않은 seam

- **저장소 인터페이스와 어댑터 여러 개**: 저장 방식은 JSON 파일 하나뿐이다. 어댑터가 하나뿐인 seam은 가정에 불과해서 만들지 않는다. SQLite로 바꿀 때는 `main/persistence` 안만 바꾸면 된다(ADR 0001).
- **화면 상태 라이브러리**: 상태는 실행 취소 이력(`UndoHistory`, 지금 `Data`를 품음) 하나와 `dispatch`가 전부라서 React 기본 기능으로 충분하다.
