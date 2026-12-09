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
| `search(data, query)` | 제목과 메모 검색 |
| `detail(data, ref, today)` | 상세 패널에 보여줄 업무 또는 할 일 |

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
| `load()` | `Data`를 읽는다. 파일이 없으면 빈 `Data`를 돌려준다. 파일이 깨졌으면 깨진 파일을 옆으로 치워 두고 가장 최근의 온전한 백업을 읽는다 |
| `save(data)` | 임시 파일에 쓴 뒤 이름을 바꾼다. 그날 첫 저장이면 그 전 파일을 `backups/data-YYYY-MM-DD.json`으로 복사하고, 7일치만 남긴다 |

- 파일 위치: `dir`은 main이 넘겨준다. 실제 값은 Electron의 `app.getPath('userData')`로 `~/Library/Application Support/Tasker`다.
- `Data`에는 `version` 필드가 있다. 읽을 때 버전을 확인하고, 형식이 바뀌면 이 모듈 안에서 옮긴다.
- 테스트는 임시 폴더에 진짜 파일을 만들어서 한다. fs를 흉내 내지 않는다.

## 3. 브리지 `src/preload`

`window.tasker = { load(): Promise<Data>, save(data): Promise<void> }`

Electron의 프로세스 경계를 넘기 위한 어댑터일 뿐이고, 동작은 없다. 저장은 **전체 스냅샷**을 보내는 방식이다. 혼자 쓰는 앱이라 데이터가 수천 건 수준이어서 충분하다.

## 4. 화면 상태 `src/renderer/src/app`

`useTasker()` → `{ data, today, dispatch }`

- `dispatch`는 `apply`를 부르고 상태를 바꾼 뒤, 저장을 300ms 단위로 묶어서 보낸다.
- `today`는 창이 다시 포커스를 받을 때, 그리고 자정에 새로 계산한다.

## 일부러 두지 않은 seam

- **저장소 인터페이스와 어댑터 여러 개**: 저장 방식은 JSON 파일 하나뿐이다. 어댑터가 하나뿐인 seam은 가정에 불과해서 만들지 않는다. SQLite로 바꿀 때는 `main/persistence` 안만 바꾸면 된다(ADR 0001).
- **화면 상태 라이브러리**: 상태는 `Data` 하나와 `dispatch`가 전부라서 React 기본 기능으로 충분하다.
