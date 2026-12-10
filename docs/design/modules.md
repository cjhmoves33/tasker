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
│  scopeView / sidebar / calendar / search / detail    │  └──────┬──────┘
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
| `scopeView(data, scope, today)` | 체크리스트 뷰의 범위 하나를 그룹과 줄로 계산한다. 줄마다 D-n, 영업일, 진행률, 경고 같은 파생 값이 들어 있다 |
| `sidebar(data, today)` | 사이드바: 범위별 개수, 리스트 ▸ 업무(D-n), 미분류 |
| `calendar(data, filter, today)` | 캘린더 뷰에 그릴 업무 막대와 할 일 항목 |
| `search(data, query, today)` | 제목과 메모 검색 |
| `detail(data, ref, today)` | 상세 패널에 보여줄 업무 또는 할 일. 할 일이면 옮길 수 있는 업무 목록(`projectOptions`)도 준다 |
| `resolveScope(data, scope)` | 지워진 리스트·업무를 가리키는 범위를 오늘로 돌린다 |
| `homeScopeOf(data, ref)` | 항목이 속한 범위(업무 → 그 업무, 할 일 → 소속 업무 또는 기본함) |

- 질의는 데이터 하나당 한 번 만드는 색인(업무 찾기, 진행률, 검색용 소문자 텍스트)을 `WeakMap`에 기억해 두고 쓴다. `apply`가 늘 새 `Data`를 돌려주므로 객체 동일성이 곧 무효화 기준이다.

- `ctx = { today, newId, now }`: 시계와 ID 생성기를 바깥에서 받는다. 그래서 테스트에서 시간을 고정할 수 있다.
- 잘못된 명령은 `DomainError`(코드 포함)를 던진다. 예: 마감 없는 업무, 없는 ID.
- 명령 종류: 리스트·업무·할 일의 생성/수정/삭제, 업무 완료/되돌리기, 할 일 체크, 빠른 추가(`quickAdd`: 범위에 따라 무엇을 만들지 도메인이 정한다).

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

`window.tasker = { load(): Promise<IpcResult<Data>>, save(data): Promise<IpcResult>, saveSync(data): IpcResult }`

`IpcResult`는 `{ ok: true, value? } | { ok: false, reason }`이다. main은 실패를 예외로 던지지 않고 이유를 담아 돌려준다.

`saveSync`는 창이 닫힐 때 아직 보내지 않은 저장을 끝내는 용도다. 실패해도 반드시 `false`를 돌려줘서 화면이 멈추지 않는다.

**보안 경계** (`src/main/security.ts`)
- preload 브리지는 창에 붙어 있어서, 창이 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있다. 그래서 창은 앱 화면(`isAppUrl`) 밖으로 이동하지 못한다(`will-navigate` 차단).
- 새 창은 만들지 않는다. http·https 링크만 기본 브라우저로 연다(`setWindowOpenHandler` → `shell.openExternal`). 메모의 링크도 이 길로 간다.
- IPC 핸들러는 보낸 쪽(`senderFrame.url`)이 앱 화면인지 확인하고, 저장 모듈은 형식이 틀린 데이터를 쓰지 않는다(`isData`).
- 화면은 불러오기·저장 실패를 알림으로 보여 준다. 저장 실패는 다음 저장이 성공하면 사라진다.

Electron의 프로세스 경계를 넘기 위한 어댑터일 뿐이고, 동작은 없다. 저장은 **전체 스냅샷**을 보내는 방식이다. 혼자 쓰는 앱이라 데이터가 수천 건 수준이어서 충분하다.

## 4. 화면 상태 `src/renderer/src/app`

`useTasker()` → `{ data, today, dispatch, problem, retrySave }`

- `dispatch`는 `apply`를 부르고 상태를 바꾼 뒤, 저장을 300ms 단위로 묶어서 보낸다. 규칙에 어긋나면 데이터를 바꾸지 않고 화면에 보여 줄 한국어 문구를 돌려준다.
- 상세 패널은 App이 `detail()`로 정한다. 지워진 항목이면 null이 되어 패널이 닫힌다. 범위도 App이 `resolveScope()`로 정한다.
- `today`는 창이 다시 포커스를 받을 때, 그리고 자정에 새로 계산한다.

## 5. 개발·캡처용 장치

화면을 자동으로 띄워 확인하려고 둔 장치다. **패키지 앱(`app.isPackaged`)에서는 읽지 않는다.**

| 환경 변수 | 하는 일 |
|---|---|
| `TASKER_DATA_DIR` | 데이터 폴더를 바꾼다(실제 데이터를 건드리지 않고 시험할 때) |
| `TASKER_STATE` | 첫 화면 상태(JSON). main이 `?state=`로 화면에 넘긴다 |
| `TASKER_SHOT` | 화면을 PNG로 한 번 찍고 종료한다 |
| `TASKER_SCRIPT` | 찍기 전에 화면에서 실행할 스크립트(클릭·입력 시험용) |
| `TASKER_THEME` | `dark` 또는 `light`로 테마를 고정한다(다크 모드 확인용) |
| `ELECTRON_RENDERER_URL` | electron-vite 개발 서버 주소. 이것도 패키지 앱에서는 읽지 않는다 |

캡처 중(`TASKER_SHOT`)에는 외부 브라우저를 열지 않고 막은 주소를 로그로만 남기고, `TASKER_SCRIPT`의 반환값을 `[script-result]` 로그로 남긴다.

## 일부러 두지 않은 seam

- **저장소 인터페이스와 어댑터 여러 개**: 저장 방식은 JSON 파일 하나뿐이다. 어댑터가 하나뿐인 seam은 가정에 불과해서 만들지 않는다. SQLite로 바꿀 때는 `main/persistence` 안만 바꾸면 된다(ADR 0001).
- **화면 상태 라이브러리**: 상태는 `Data` 하나와 `dispatch`가 전부라서 React 기본 기능으로 충분하다.
