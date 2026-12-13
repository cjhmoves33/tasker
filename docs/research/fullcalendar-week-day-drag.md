# FullCalendar v7: 주·일 뷰와 끌어서 일정 바꾸기

조사일 2026-12-09. 대상은 설치된 `@fullcalendar/react` 7.1.5다(`node_modules/@fullcalendar/react`, 내부 의존 `@full-ui/headless-calendar` 7.1.5).
v2 명세(캘린더 주·일 뷰, 캘린더에서 끌어서 일정 바꾸기)를 쓰기 전에 사실을 모은 문서다.

## 요약

1. 주·일 뷰(`@fullcalendar/react/timegrid`)와 끌기(`@fullcalendar/react/interaction`)는 이미 설치된 패키지의 하위 경로이고 MIT다. 새로 설치할 것은 없다.
2. 끌기와 크기 조절은 `editable`, 일정별 `durationEditable`, `eventAllow`로 우리 규칙에 맞출 수 있다. `eventDrop`·`eventResize` 인자는 v6와 같은 모양이다(`event`, `oldEvent`, `delta`, `revert`).
3. 데이터는 우리 저장소가 가진다. 그래서 놓기에 성공하면 dispatch로 저장소를 고치고, 도메인이 거절하면 반드시 `info.revert()`를 부른다. 부르지 않으면 화면과 데이터가 어긋난 채 남는다(실측).
4. 칸 안 체크박스는 지금 코드로도 클릭하면 체크된다. 하지만 체크박스를 누른 채 끌면 일정이 옮겨지고, Space 키로는 체크되지 않는다(실측). 체크박스 감싸개에 `onMouseDownCapture`와 `onKeyDown`의 `stopPropagation`을 넣으면 세 문제가 다 풀린다(실측).
5. v1 설정 중 `now={today}`와 `height="auto"`는 주·일 뷰에서 바꿔야 한다. `now={today}`를 두면 현재 시각 선이 00:00에 붙고, `height="auto"`를 두면 `scrollTime`이 듣지 않는다(실측).

## 조사 방법

- **1차 자료**: 설치된 패키지의 타입 정의와 빌드된 JS, v7 공식 문서(fullcalendar.io/docs, 문서 머리에 "FullCalendar v7 documentation"이 표시된 쪽), v6 비교용 GitHub 소스(태그 `v6.1.15`).
- 설치된 JS는 빌드 결과라 파일 이름이 해시다. 인용은 `chunks/<파일>.js:<줄>` 형식으로 하고, 경로 앞부분 `node_modules/@fullcalendar/react/`는 생략한다.
- **실측**: 스크래치 폴더에 시험 페이지를 하나 만들어 Electron 45.6.2로 띄우고, `webContents.sendInputEvent`로 마우스와 키를 보냈다. 패키지는 레포의 `node_modules`를 그대로 썼다(FullCalendar 7.1.5, React 19.3.1, Astryx 0.7.21, classic 테마, `CheckboxInput`). 앱 본체는 고치지 않았고, 앱의 `calendar.css`도 쓰지 않았다. 시험 파일 위치는 `/private/tmp/claude-501/s/954407473414/scratchpad/fc/`이다(임시 폴더라 지워질 수 있다).
  - 시험 데이터: 시각 있는 할 일 t1(12-09 09:00), 종일 할 일 t2(12-10), 업무 p1(시작일 12-08~마감 12-10), 시작일 없는 업무 p2(마감 12-11). 업무는 v1처럼 `end = 마감 + 1일`로 넘겼다.
- 문서와 설치된 소스가 다른 곳은 소스를 따르고, 그 자리에 적었다.

---

## 1. 주·일 뷰: 가져오기, 라이선스, 옵션

### 1.1 가져오기

```tsx
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'      // timeGridWeek, timeGridDay
import interactionPlugin from '@fullcalendar/react/interaction' // 끌기·크기 조절·dateClick
import koLocale from '@fullcalendar/react/locales/ko'
import classicThemePlugin from '@fullcalendar/react/themes/classic'

<FullCalendar plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, classicThemePlugin]} … />
```

- 하위 경로는 `package.json`의 `exports`에 있다(`./timegrid`, `./interaction`, `./daygrid`). v6의 `@fullcalendar/timegrid`, `@fullcalendar/interaction` 패키지는 쓰지 않는다. 근거: `node_modules/@fullcalendar/react/package.json`, 공식 이전 안내 https://fullcalendar.io/docs/upgrading-from-v6 ("Standard packages such as `@fullcalendar/daygrid` moved to `@fullcalendar/react/*` entrypoints").
- React 문서 https://fullcalendar.io/docs/react 의 예제에는 `daygrid` 하위 경로만 나온다. `timegrid`·`interaction` 하위 경로는 설치된 패키지에서 확인했다. 스크래치에서 Node로 import해 보니 timegrid 플러그인은 `name: 'timegrid'`, 뷰는 `timeGrid`, `timeGridDay`, `timeGridWeek`였고, interaction은 `default`, `Draggable`, `ThirdPartyDraggable`을 내보냈다.
- timegrid 플러그인은 daygrid를 의존 플러그인으로 스스로 끌어온다(`deps: [dayGridPlugin]`, `chunks/896011a0.js:72`). 종일 줄이 daygrid 부품이라서다.

### 1.2 라이선스

- `@fullcalendar/react`와 `@full-ui/headless-calendar`의 `package.json`은 둘 다 `"license": "MIT"`이고, `LICENSE.md`도 MIT 전문이다.
- 플러그인 목록 https://fullcalendar.io/docs/plugin-index 에서 `interaction`, `daygrid`, `timegrid`에는 Premium 표시가 없다. Premium은 `scrollgrid`, `timeline`, `adaptive`(인쇄), `resource-*`뿐이다.
- 가격 안내 https://fullcalendar.io/pricing (v7.1.5 기준) 의 Standard는 "Every standard view and feature", "MIT license, commercial use included"다.
- 정리하면 timegrid와 interaction은 무료(MIT)다. 다만 `eventPrintLayout`(시간 칸 인쇄)은 premium `adaptive` 플러그인이 필요하다(`chunks/fa1f8f07.d.ts`의 `eventPrintLayout` 주석).

### 1.3 옵션

기본값은 `chunks/05217201.js:2227`의 `BASE_OPTION_DEFAULTS`와 `chunks/896011a0.js:72`의 timeGrid 뷰 기본값에서 읽었다. 설명은 `chunks/fa1f8f07.d.ts`의 주석이다.

| 옵션                                     | 기본값                      | 하는 일                                                 | 우리에게                                                                 |
| ---------------------------------------- | --------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------ |
| `locale={koLocale}`                      | –                           | 버튼·종일 표기 한국어                                   | 이미 씀                                                                  |
| `firstDay={1}`                           | 로케일 값                   | 주 시작 요일                                            | ko 로케일에는 주 시작 설정이 없다(`locales/ko.js`). v1처럼 직접 1을 준다 |
| `allDaySlot`                             | timeGrid에서 `true`         | 위쪽 종일 줄 표시. `false`면 종일 일정이 아예 안 보인다 | 업무 막대와 시각 없는 할 일이 여기에 놓인다                              |
| `allDayText`                             | ko: `'종일'`                | 종일 줄 머리말                                          | 바꾸려면 `allDayHeaderContent`                                           |
| `nowIndicator`                           | `false`                     | 현재 시각 선                                            | 켠다. 1.5절의 `now` 함정을 본다                                          |
| `nowIndicatorSnap`                       | `'auto'`                    | 선을 시간 단위 시작에 붙일지                            | –                                                                        |
| `scrollTime`                             | `'06:00:00'`                | 처음 스크롤 위치                                        | 시간 칸에 자체 스크롤이 있어야 듣는다(1.6절)                             |
| `scrollTimeReset`                        | `true`                      | 날짜를 옮길 때마다 `scrollTime`으로 되돌림              | –                                                                        |
| `slotMinTime` / `slotMaxTime`            | `'00:00:00'` / `'24:00:00'` | 하루 중 보이는 시간 범위                                | 범위를 좁히면 그 밖의 시각 할 일은 안 보인다                             |
| `slotDuration`                           | timeGrid에서 `'00:30:00'`   | 칸 하나의 길이                                          | –                                                                        |
| `snapDuration`                           | `slotDuration`              | 끌 때 붙는 간격                                         | 할 일 시각이 30분 단위로 붙는다                                          |
| `slotHeaderFormat`, `slotHeaderInterval` | –                           | 시간 칸 머리말                                          | v6의 `slotLabel*`에서 이름이 바뀌었다                                    |
| `expandRows`                             | `false`                     | 칸을 늘려 높이를 채움                                   | –                                                                        |
| `eventMinHeight` / `eventShortHeight`    | `15` / `30`(px)             | 짧은 일정의 최소 높이, 짧은 모양 기준                   | 2.1절                                                                    |
| `headerToolbar`                          | 없음(v7은 기본으로 끔)      | 제목과 버튼                                             | v1처럼 직접 지정한다                                                     |

- 뷰 전환 버튼 글자는 `buttons[이름].text` → 로케일의 `<단위>TextLong` → `<단위>Text` 순으로 정해진다(`chunks/fead9d6f.js:476-485`). ko 로케일에는 `monthText: '월'`, `weekTextLong: '주'`, `dayText: '일'`이 있어서 `'dayGridMonth,timeGridWeek,timeGridDay'`만 써도 월·주·일로 나온다. v6의 `buttonText`는 v7에서 없어졌다(upgrading-from-v6).
- 실측 화면에서 주 뷰 머리말은 "7일 (월)" … "13일 (일)"로 월요일부터 나왔고, 시간 머리말은 "오전 8시", 종일 줄 머리말은 "종일"이었다.

```tsx
headerToolbar={{ start: 'title', end: 'dayGridMonth,timeGridWeek,timeGridDay prev,today,next' }}
nowIndicator
scrollTime="08:00:00"
height="100%"  // 또는 px. 'auto'는 1.6절 참고
```

### 1.4 `now`를 고정값으로 주면 시각이 어긋난다

- 소스: `now`가 함수가 아니면, 처음 마운트할 때 그 값을 기준점으로 한 번 잡고, 그 뒤로는 실제로 흐른 시간만 더한다(`CalendarNowManager`, `chunks/fead9d6f.js:678-725`). 처음 이후에 `now` 값을 바꿔도 무시한다(시간대가 바뀔 때만 다시 읽는다).
- 문서(https://fullcalendar.io/docs/now)에는 고정값이 계속 흐르는지가 적혀 있지 않다. 동작은 소스를 따른다.
- v1은 `now={today}`(`'2026-12-09'`처럼 날짜만)를 넘긴다. 그러면 FullCalendar의 "지금"은 마운트 시점의 00:00부터 흐르기 시작한다.
- 실측(일 뷰, 실제 시각 16:45):

```
now 미지정            → 현재 시각 선이 16:30 칸에 있음
now="2026-12-09"     → 16:30 칸의 선이 없고, 00:00 위치에 선이 생김
```

- 월 뷰에서도 같은 원인으로 오늘 칸 강조가 늦게 넘어갈 수 있다. 예를 들어 14시에 열어 둔 채 자정을 넘기면 다음 날 14시까지 어제가 오늘로 칠해진다. 소스를 읽고 내린 추론이고, 실측은 하지 않았다.
- 대안: `now`를 빼서 시스템 시계를 쓰거나, `now={() => new Date()}`처럼 함수로 넘긴다(함수는 매번 다시 부른다, `getEpochMs`).

### 1.5 `height="auto"`면 시간 칸에 스크롤이 없다

- 실측(주 뷰, `scrollTime="08:00:00"`):

```
height={900}    → 캘린더 높이 900, 시간 칸 자체 스크롤 있음(scrollTop 391, 08:00이 위쪽에 보임)
height="auto"   → 캘린더 높이 1291, 자체 스크롤 없음(00:00부터 24시간 전체를 그림, scrollTime 무효)
```

- v1 월 뷰는 `height="auto"`를 쓴다. 주·일 뷰로 바꿀 때는 높이를 정해 줘야 한다. 뷰별로 다른 값을 주려면 `views={{ timeGrid: { height: … } }}`처럼 뷰별 옵션을 쓴다. 뷰별 옵션이 높이에도 먹는지는 시험하지 않았다.

---

## 2. 시간 칸과 종일 줄에서 그려지는 모양

### 2.1 끝 시각이 없는 시각 일정(할 일)

- `end` 없이 `start: '2026-12-09T09:00'`만 넘기면 `defaultTimedEventDuration`(기본 `'01:00:00'`)만큼의 길이로 그린다. 일정의 `end`는 비어 있는 채로 둔다(`hasEnd: false`). 다만 `forceEventDuration: true`면 끝을 실제로 채운다(`parseSingle`, `chunks/05217201.js:3061` 이하. 문서 https://fullcalendar.io/docs/event-parsing 의 "If omitted, your events will appear to have the default duration").
- 실측: 30분 칸이 25px일 때 09:00 할 일은 09:00 줄에서 시작해 높이 49px, 즉 1시간 블록이었다. 놓은 뒤 `event.endStr`은 `''`였다.
- "시각이라는 한 점"으로 보이게 하는 방법은 세 가지다. `defaultTimedEventDuration: '00:30:00'`(한 칸), 15분 같은 더 짧은 값과 `eventMinHeight`, 또는 `eventContent`에서 `info.isShort`(높이가 `eventShortHeight` 미만이면 참)를 보고 한 줄 모양을 쓰는 것이다. 어느 쪽인지는 명세가 정한다.

### 2.2 주 뷰의 종일 줄

- 종일 일정(`allDay: true`)은 위쪽 종일 줄에 daygrid와 같은 방식으로 날짜 칸을 가로질러 그린다(`TimeGridView.render`가 일정을 종일·시각으로 나눈다, `chunks/896011a0.js`의 `AllDaySplitter`).
- 실측: p1(12-08~12-10)은 화·수·목 세 칸 폭(437px) 막대 하나, p2(시작일 없음)는 금요일 한 칸, t2는 목요일 칸에 그려졌다.
- `nextDayThreshold`는 TimeGrid에 적용되지 않는다(`chunks/fa1f8f07.d.ts`의 `nextDayThreshold` 주석).
- 주를 넘는 업무는 그 주에 보이는 부분만 그린다. `info.isStart`/`info.isEnd`로 잘린 쪽인지 알 수 있다.

### 2.3 일 뷰

- 실측(12-09 일 뷰): p1(12-08~12-10)은 종일 줄 전체 폭(1034px)으로 그렸다. 이날은 시작일도 마감도 아니므로 `isStart`, `isEnd`가 모두 거짓이고, 크기 조절 손잡이도 없었다(0개). 손잡이는 `isStart`/`isEnd`일 때만 붙는다(`chunks/cf80de9d.js:605-606`).
- 지금 `eventContent`는 `info.isEnd`일 때만 남은 기간을 쓴다. 그래서 일 뷰에서 업무 중간 날을 보면 남은 기간 글자가 없다. 명세가 정할 일이다.
- 다른 날짜의 일정(p2, t2)은 그리지 않는다.

---

## 3. 끌기와 크기 조절

### 3.1 옵션

```tsx
editable                  // 끌기와 크기 조절을 함께 켠다. interaction 플러그인 필요
eventStartEditable        // 끌기만 따로. editable보다 우선
eventDurationEditable     // 크기 조절만 따로. editable보다 우선
eventResizableFromStart   // 시작 쪽 모서리도 끌 수 있게. 캘린더 단위 옵션(일정별 값 없음)
eventDragMinDistance={5}  // 마우스가 이만큼(px) 움직여야 끌기 시작. 기본 5, 마우스에만 적용
allDayMaintainDuration    // 종일 줄과 시간 칸 사이를 옮길 때 길이 유지. 기본 false
eventAllow={(span, event) => boolean}
```

근거: `chunks/fa1f8f07.d.ts:2178`(editable), `:2482`(eventStartEditable), `:2488`(eventDurationEditable), `:2397`(eventResizableFromStart), `:2355`(eventDragMinDistance), `:2306`(allDayMaintainDuration), `:2506`(eventAllow). 기본값은 `chunks/05217201.js:2227` 이하(`editable: false`, `eventDragMinDistance: 5`, `allDayMaintainDuration: false`, `dragRevertDuration: 500`). 문서 목록은 https://fullcalendar.io/docs/event-dragging-resizing.

### 3.2 일정별로 덮어쓰기

- 일정 입력에 `editable`, `startEditable`, `durationEditable`, `overlap`, `constraint`, `allow`를 넣을 수 있다(`EVENT_UI_REFINERS`, `chunks/fa1f8f07.d.ts:1352` 이하. 문서 https://fullcalendar.io/docs/event-parsing).
- 우선순위: 캘린더 옵션(`editable` → `eventStartEditable`/`eventDurationEditable`)이 바탕이고, 이벤트 소스, 일정 순으로 덮는다. 값이 `null`이 아닌 쪽이 이긴다(`createEventUi`·`combineTwoEventUis`, `chunks/05217201.js:2950-2980`. 캘린더 쪽 매핑은 `chunks/fead9d6f.js:1158-1170`).
- `allow`는 덮어쓰지 않고 쌓인다. 캘린더의 `eventAllow`와 일정의 `allow`를 둘 다 통과해야 한다(`allows: item0.allows.concat(item1.allows)`).
- `eventResizableFromStart`는 캘린더 옵션뿐이다. 일정에 `durationEditable: false`를 주면 양쪽 손잡이가 다 사라진다. 실측에서 할 일(`durationEditable: false`)은 손잡이가 0개였다.

### 3.3 `eventAllow`

```ts
type AllowFunc = (span: DateSpanApi, movingEvent: EventImpl | null) => boolean;
// DateSpanApi = { start: Date; end: Date; startStr: string; endStr: string; allDay: boolean }
```

- 근거: `chunks/fa1f8f07.d.ts:1332-1349`, 호출하는 곳은 `chunks/899c4946.js:126-140`.
- `span`은 옮긴 뒤 일정 전체의 범위다(끝 포함, 끝은 배타적). 두 번째 인자는 **옮기기 전** 일정이다(`calendarEventStore`에서 원본을 꺼낸다).
- 끌기와 크기 조절 둘 다, 포인터가 새 칸에 닿을 때마다 불린다(문서 https://fullcalendar.io/docs/eventAllow: "consulted while the user is resizing an event, for each proposed new span"). 실측에서도 칸마다 한 번씩 불렸다.
- 실측: 업무 p1을 시간 칸으로 끌 때 `span.allDay === false`면 `false`를 돌려주게 했다. 그러자 놓아도 `eventDrop`이 불리지 않았고 막대는 제자리에 있었다.

### 3.4 `eventDrop` / `eventResize` 시그니처

```ts
// chunks/fa1f8f07.d.ts:954-966, 1044-1050
interface EventChangeInfo {
  oldEvent: EventImpl;
  event: EventImpl;
  relatedEvents: EventImpl[];
  revert: () => void;
}
interface EventDropInfo extends EventChangeInfo {
  el: HTMLElement;
  delta: Duration;
  jsEvent: MouseEvent;
  view: ViewApi;
}
interface EventResizeDoneInfo extends EventChangeInfo {
  el: HTMLElement;
  startDelta: Duration;
  endDelta: Duration;
  jsEvent: MouseEvent;
  view: ViewApi;
}
// Duration = { years: number; months: number; days: number; milliseconds: number }  (@full-ui/headless-calendar)
```

- v6와 비교: v6 GitHub 소스(`packages/interaction/src/interactions/EventDragging.ts`, 태그 v6.1.15)의 `computeEventMutation`과 v7의 계산은 같다. 날짜 차이는 일 단위, 시각 차이는 밀리초 단위로 낸다(`diffDayAndTime`, `@full-ui/headless-calendar/index.js:38`). v7에는 정확한 순간(instant) 기준 밀리초 delta를 쓰는 분기가 새로 생겼다(`computeHitDelta`, `chunks/614d83de.js:1402-1420`). 하지만 7.1.5의 DayGrid·TimeGrid 칸은 그 값(`instantStartMs`)을 넣지 않는다(`chunks/9577d4c5.js:964-997`). 그래서 실제 delta 모양은 v6와 같다.
- 문서 https://fullcalendar.io/docs/eventDrop 에는 `oldResource`/`newResource`도 있다. 이 둘은 premium 리소스 플러그인이 붙일 때만 생기고, 설치된 타입에는 없다.
- 실측한 `eventDrop` 값:

```
t1 09:00(수) → 금 14:00     delta {days:2, ms:18000000}  event.startStr "2026-12-11T14:00:00+09:00", endStr "", allDay false
t1 금 14:00 → 토 종일 줄    delta {days:1, ms:0}         event.startStr "2026-12-12", allDay true
t2 목 종일 → 수 10:00 칸    delta {days:-1, ms:36000000} event.startStr "2026-12-09T10:00:00+09:00", allDay false
p1 막대 +1일(종일 줄 안)     delta {days:1}               start "2026-12-09", end "2026-12-12"(시작·끝 함께 이동)
p2 시작 모서리 2일 왼쪽      eventResize startDelta {days:-2}, endDelta {days:0}  start "2026-12-09", end "2026-12-12"
p1 끝 모서리 +1일           eventResize endDelta {days:1}  start "2026-12-08", end "2026-12-12"
```

- delta보다 `info.event.startStr`/`endStr`/`allDay`(옮긴 뒤 절대값)를 쓰는 편이 간단하다. 종일 일정은 `'YYYY-MM-DD'`, 시각 일정은 `'YYYY-MM-DDTHH:mm:ss+09:00'`으로 나온다(`buildRangeEdgeOutput`, `chunks/05217201.js:2608`). API의 날짜 값은 여전히 `Date`다(upgrading-from-v6: "API dates are still legacy `Date` objects").
- 순서: `eventDragStop` → (FullCalendar 내부 저장소에 새 위치를 먼저 반영) → `eventDrop` → `eventChange`(`chunks/614d83de.js:1566-1603`). `eventChange`도 같은 변경에 불리므로 둘 다 처리하면 두 번 처리하게 된다.
- 같은 칸에 도로 놓으면 `eventDrop`이 불리지 않는다(`isHitsEqual` → mutation 없음, `chunks/614d83de.js:1535-1537`).

### 3.5 종일 줄과 시간 칸 사이 옮기기

- 소스(`computeEventMutation`, `chunks/614d83de.js:1737-1773`): 놓은 칸의 `allDay`가 원래와 다르면 `allDay`를 바꾸고 `hasEnd`를 `allDayMaintainDuration`(기본 `false`)으로 둔다. 기본값이면 끝이 지워져 기본 길이(종일 1일, 시각 1시간)로 다시 그린다. 문서 https://fullcalendar.io/docs/allDayMaintainDuration 과 같다.
- 시간 칸 → 종일 줄: 시각이 사라지고 날짜만 남는다(실측 t1). 종일 줄 → 시간 칸: 놓은 칸의 시각이 붙는다(실측 t2, 30분 단위).
- 업무 막대도 막지 않으면 시간 칸으로 들어간다. 그러면 여러 날 기간이 사라진다. `eventAllow`로 막을 수 있다(실측, 3.3).

### 3.6 월 뷰 안에서 끌기

- 실측: p1(12-08~12-10)을 한 주 아래로 끌자 delta `{days: 7}`이었고, 시작·끝이 함께 12-15~12-18(배타적)로 옮겨졌다. 시각 할 일 t1을 월 뷰에서 이틀 옮기자 delta `{days: 2, ms: 0}`이었고 시각 09:00은 그대로였다. 월 뷰에서는 시각을 바꿀 수 없다.
- 끄는 동안 보이는 모양: 월 뷰와 종일 줄에서는 원래 요소를 복제한 DOM(`cloneNode(true)`)을 `document.body`에 붙여 마우스를 따라 움직인다(`ElementMirror`, `chunks/614d83de.js:295-441`. upgrading-from-v6: "Dragged mirror elements now always attach to `<body>`"). 시간 칸에서는 FullCalendar가 `eventContent`를 `isMirror: true`로 한 번 더 그려 칸 안에 보여 주고, 복제본은 숨긴다.
- 실측: 시험 페이지에서 캘린더 감싸개에 CSS 변수(`--tk-test`)를 두고 막대가 그 변수를 쓰게 했다. 제자리 막대는 그 색으로 칠해졌지만, `body`에 붙은 복제본은 변수를 받지 못해 대체색으로 칠해졌다. 우리 `calendar.css`의 `.tk-calendar { --fc-classic-* }`도 복제본에는 닿지 않는다. 반면 `--tk-hue-*`는 막대 요소의 인라인 style이라 복제본에도 따라간다. 실제 앱에서 복제본이 어떻게 보이는지는 확인하지 않았다.

### 3.7 크기 조절 손잡이

- v7에서 손잡이는 `eventContent` 바깥에 형제 요소로 붙는다. 테마의 `rowEventBeforeClass`/`rowEventAfterClass`(시간 칸은 `columnEvent*`)가 클래스를 줄 때만 생긴다(`chunks/cf80de9d.js:645-653`). classic 테마는 이 클래스를 준다(`themes/classic/index.js`). 테마 플러그인 없이 쓰면 손잡이가 생기지 않을 것으로 보인다. 소스만 읽었고 실측하지 않았다.
- classic 테마의 손잡이는 너비 8px로 가장자리에 걸쳐 있고(`inset-inline-start: -4px`), 평소에는 `display: none`이다. 일정 위에 마우스를 올릴 때만 보인다(`themes/classic/theme.css:211`, `:810`).
- 크기 조절은 시작한 영역(종일 줄 또는 시간 칸) 안에서만 된다(`EventResizing`이 자기 부품의 칸만 본다, `chunks/614d83de.js:1928`). 시작이 끝을 넘을 수 없다(`computeMutation`, `chunks/614d83de.js:1941-1975`). 그러니 "시작일 ≤ 마감"은 FullCalendar 쪽에서도 지켜진다.

### 3.8 데이터를 우리가 가질 때의 흐름

소스가 하는 일:

```
놓기 ─▶ FC 내부 저장소에 새 위치를 먼저 반영(MERGE_EVENTS)
     ─▶ eventDrop(info) 호출 ── info.revert()는 내부 저장소를 옛 위치로 되돌릴 뿐
     ─▶ (우리가 events prop을 새 배열로 바꾸면) RESET_RAW_EVENTS: 배열 전체를 다시 읽는다
           이때 일정 id가 같으면 내부 id를 그대로 이어 쓴다 → 요소를 새로 만들지 않는다
```

- 근거: `chunks/614d83de.js:1573-1600`, `chunks/b993ed88.js:291-336`(events가 바뀌면 `RESET_RAW_EVENTS`), `chunks/572d1514.js:50-54, 128-148`(`buildPublicIdMaps`), `chunks/05217201.js:3042`(`defId`를 공개 id로 재사용).
- `events` prop이 같은 배열(같은 참조)이면 아무 일도 하지 않는다(`prevCalendarOptions[optionName] !== newCalendarOptions[optionName]`, `chunks/fead9d6f.js:970-981`). v1은 `useMemo`로 데이터가 그대로면 같은 배열을 넘긴다.

실측(t1을 수 09:00 → 금 14:00으로 끈 뒤):

| `eventDrop`에서 한 일 | 놓은 직후 화면 | 우리 데이터 | 관계없는 다시 그리기 뒤(t2 체크) |
| --------------------- | -------------- | ----------- | -------------------------------- |
| 저장소 갱신           | 금 14:00       | 금 14:00    | 금 14:00                         |
| 아무것도 안 함        | **금 14:00**   | 수 09:00    | 수 09:00으로 튀어 돌아감         |
| `info.revert()`       | 수 09:00       | 수 09:00    | 수 09:00                         |

정리:

- **성공**: dispatch로 저장소를 고친다. FullCalendar가 이미 새 자리에 그려 두었으므로, 그 뒤 새 배열이 들어와도 자리가 같아 깜빡이지 않는다. `revert`는 부르지 않는다.
- **거절**(도메인 오류, 확인 창 취소): 반드시 `info.revert()`를 부른다. 데이터가 그대로면 `events`가 같은 참조라 FullCalendar가 스스로 돌아오지 않는다.
- v1의 `dispatch`는 도메인 오류면 문구를, 성공이면 `null`을 동기로 돌려준다(`src/renderer/src/app/useTasker.ts:82-101`). 이 값으로 바로 나눌 수 있다.

```tsx
eventDrop={(info) => {
  const entry = info.event.extendedProps.entry as Item
  const error = dispatch(commandFromDrop(entry, info.event)) // 'task.update' | 'project.update'
  if (error) info.revert()
}}
// 할 일: { scheduled: e.startStr.slice(0, 10), time: e.allDay ? null : e.startStr.slice(11, 16) }
// 업무: { start: 원래 시작일이 있었으면 e.startStr.slice(0, 10) 아니면 null, due: addISODays(e.endStr.slice(0, 10), -1) }
```

주의할 점:

- **id는 업무와 할 일을 통틀어 겹치면 안 된다.** 다시 읽을 때 공개 id로 내부 id를 찾기 때문에, 같은 id가 둘이면 하나가 다른 하나를 덮는다. 지금은 `crypto.randomUUID()`라 겹치지 않는다.
- **id가 없으면** 다시 읽을 때마다 내부 id가 새로 생긴다. 그러면 일정 요소를 다시 만들게 되어 깜빡임이 생기고 포커스도 잃는다. 소스에서 읽은 내용이고 실측하지 않았다.
- `revert`는 FullCalendar 화면만 되돌린다. v2의 "실행 취소"는 우리 저장소에서 해야 한다.
- 놓은 직후부터 우리가 다시 그리기 전까지, FullCalendar 쪽 일정의 `extendedProps.entry`는 옛 값이다(위치만 새것). 같은 틱에 dispatch하면 문제없다.

---

## 4. 칸 안 체크박스와 끌기

### 4.1 일정 위에서 mousedown이 일어나면 FullCalendar가 하는 일

1. 뷰 루트 요소에 **네이티브** `mousedown` 리스너가 있다(`PointerDragging`, `chunks/614d83de.js:127`). 이 리스너는 뷰마다 `registerInteractiveComponent`로 붙는다(`chunks/fead9d6f.js:1911`). 눌린 요소에서 `closest('끌 수 있는 일정 클래스')`를 찾으면 끌기 후보가 된다. 체크박스도 일정 요소 안에 있으므로 후보가 된다.
2. 마우스일 때는 곧바로 `mousedown`의 `preventDefault()`를 부르고(`chunks/614d83de.js:847`), `body`의 텍스트 선택을 막는다. 그래서 체크박스에 포커스가 가지 않는다(실측: 클릭 뒤 `document.activeElement`가 `BODY`).
3. 마우스가 `eventDragMinDistance`(5px) 이상 움직여야 끌기가 시작된다(`chunks/614d83de.js:860-868, 1443`). 그 전에 떼면 끌기는 없고, 브라우저의 `click`은 정상으로 일어난다.
4. `click`도 뷰 루트의 네이티브 리스너가 받아 `eventClick`을 부른다(`EventClicking`, `chunks/fead9d6f.js:1836-1856`). v1은 `eventClick` 안에서 `.tk-check`을 걸러 낸다.
5. 일정이 `eventClick` 처리기를 가지면, 일정 요소는 키보드로 고를 수 있게 된다. 이 요소에 React `onKeyDown`이 붙어, Enter나 Space를 누르면 `eventClick`을 부르고 `preventDefault()`를 한다(`getEventTagAndAttrs`·`createAriaKeyboardAttrs`, `chunks/05217201.js:110-118, 4102-4127`).

v7의 `@fullcalendar/react`는 Preact 래퍼가 아니라 React로 직접 그린다(upgrading-from-v6). 그래서 `eventContent`의 JSX는 앱과 같은 React 트리에 들어간다. 다만 끌기와 클릭은 위처럼 네이티브 리스너이고, 키보드만 React 처리기다. 이 차이 때문에 막는 방법이 갈린다.

```
mousedown 전달 순서(버블)
  input ─▶ .tk-check ─▶ 일정 요소 ─▶ 뷰 루트[FC 네이티브 리스너 ①] ─▶ … ─▶ #root[React 위임 리스너 ②]
  React onMouseDown 의 stopPropagation 은 ②에서 실행되므로 ①을 막지 못한다.
  React onMouseDownCapture 는 #root 캡처 단계(①보다 먼저)에서 실행되므로 막을 수 있다.
```

실측에서도 체크박스를 클릭하면 로그가 `eventClick`(FC 네이티브) → `checkbox onChange`(React) 순이었다.

### 4.2 실측: 체크박스 감싸개(`.tk-check`)에 무엇을 넣었나

| 감싸개에 넣은 것                                             | 체크박스에서 시작해 끌기 | 클릭   | 클릭 뒤 포커스 | 포커스 후 Space                     | 제목에서 끌기 |
| ------------------------------------------------------------ | ------------------------ | ------ | -------------- | ----------------------------------- | ------------- |
| 없음(v1 그대로)                                              | **일정이 옮겨짐**        | 체크됨 | 없음(BODY)     | **체크 안 됨**, `eventClick`만 불림 | 됨            |
| `onMouseDown` + `onKeyDown` stopPropagation                  | **일정이 옮겨짐**        | 체크됨 | 없음           | 체크됨                              | 됨            |
| `onMouseDownCapture` + `onKeyDown` stopPropagation           | 안 옮겨짐                | 체크됨 | 체크박스       | 체크됨                              | 됨            |
| 네이티브 `addEventListener('mousedown', stop)` + `onKeyDown` | 안 옮겨짐                | 체크됨 | 체크박스       | 체크됨                              | 됨            |

더 잰 것:

- 체크박스를 누른 채 3px 움직이면 클릭으로 처리되어 체크됐다. 8px 움직이면(감싸개 없음) 끌기가 시작됐다. 같은 칸에 놓아 `eventDrop`은 없었지만 체크도 되지 않았다. 5px 이상 흔들린 클릭은 체크가 아니라 끌기로 먹힌다.
- 월 뷰에서도 감싸개 없이 클릭하면 체크됐다.
- 감싸개를 넣어도 Space로 체크할 때 `eventClick`(대상 INPUT)이 한 번 불렸다. 이건 체크박스의 기본 동작이 만든 `click`을 FC 네이티브 리스너가 받은 것이다. v1의 `.tk-check` 거르기가 그대로 처리한다.

권장 형태:

```tsx
<span
  className="tk-check"
  // FC 끌기 시작(네이티브 mousedown)을 막는다. 이 효과가 있는 React 처리기는 캡처 단계뿐이다
  onMouseDownCapture={(e) => e.stopPropagation()}
  // 일정 요소의 Enter/Space → eventClick + preventDefault 를 막아 Space로 체크되게 한다
  onKeyDown={(e) => e.stopPropagation()}
>
  <CheckboxInput … />
</span>
```

(코드 안 주석은 이 문서를 쓰면서 붙인 설명이다.)

- 대가: 이 `mousedown`은 문서 수준의 버블 리스너에도 닿지 않는다. 예를 들어 다른 칸에 "+n개 더보기" 팝오버가 열려 있을 때 체크박스를 눌러도 팝오버가 닫히지 않는다. 팝오버는 `document`의 버블 `mousedown`으로 바깥 클릭을 감지한다(`chunks/2e5357d6.js:610-616, 724`). 이 상황은 실측하지 않았다.
- 할 일에서 "끌기를 시작할 수 있는 곳"은 체크박스를 뺀 나머지(점·시각·제목)가 된다.
- 키보드 Space 문제는 **v1에도 이미 있다**. v1도 `eventClick`이 있어서 일정 요소가 키보드 처리기를 갖기 때문이다. 다만 앱 본체가 아니라 시험 페이지에서만 확인했다.

---

## 5. v6를 기준으로 쓴 자료와 다른 점(이 앱에 걸리는 것만)

| 항목                | v6 자료에 흔한 방식                                                           | v7(설치본)                                                                                                                                                            | 근거                                                                  |
| ------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 패키지              | `@fullcalendar/timegrid`, `@fullcalendar/interaction`                         | `@fullcalendar/react/timegrid`, `/interaction`                                                                                                                        | package.json `exports`, upgrading-from-v6                             |
| 툴바                | 기본으로 제목·버튼 표시                                                       | 기본 꺼짐. `headerToolbar` 직접 지정                                                                                                                                  | upgrading-from-v6                                                     |
| 버튼 글자           | `buttonText`                                                                  | 없어짐. `buttons[이름].text`, 또는 로케일의 `monthText`/`weekTextLong`/`dayText`                                                                                      | upgrading-from-v6, `chunks/fead9d6f.js:476-485`                       |
| CSS 선택자          | `.fc-event`, `.fc-event-resizer`, `.fc-timegrid-slot` 등                      | 내부 클래스는 해시(`fc-Ci`, `fc-s9` …)라 고정 이름이 없다. `eventClass`, `dayLaneClass`, `slotLaneClass`, `allDayHeaderClass`, `nowIndicatorLineClass` 같은 훅을 쓴다 | `chunks/654ef2c1.js`, upgrading-from-v6("cannot style … `.fc-event`") |
| 훅 이름             | `slotLabel*`, `allDay*`, `nowIndicator*`, `eventClassNames`, `dayCellContent` | `slotHeader*`, `allDayHeader*`, `nowIndicatorHeader*`/`Line*`/`DotClass`, `eventClass`, `dayCellTopContent`                                                           | upgrading-from-v6                                                     |
| 색                  | `backgroundColor`, `borderColor`, `textColor`                                 | `color`, `contrastColor`                                                                                                                                              | upgrading-from-v6                                                     |
| `eventContent` 위치 | 일정 요소 전체                                                                | 안쪽 컨테이너(`eventInnerClass`). 크기 조절 손잡이는 테마가 붙이는 형제 요소                                                                                          | upgrading-from-v6, `chunks/cf80de9d.js:640-653`                       |
| 끄는 동안의 복제본  | `fixedMirrorParent`로 붙일 곳 지정                                            | 옵션 없어짐. 항상 `<body>`                                                                                                                                            | upgrading-from-v6, `chunks/614d83de.js:1449`                          |
| React 렌더링        | Preact 내부 렌더 + 포털                                                       | React로 직접 렌더. `eventContent`가 앱 트리 안에 있어 Astryx Theme·i18n 컨텍스트가 닿는다                                                                             | upgrading-from-v6                                                     |
| 날짜                | –                                                                             | `temporal-polyfill` 필수 peer. API 값은 `Date`                                                                                                                        | upgrading-from-v6                                                     |
| 시간 표기           | "10:00 AM – 11:00 AM"                                                         | Intl 기반으로 바뀜(실측: "오전 9:00", "오후 2:00")                                                                                                                    | upgrading-from-v6                                                     |
| `eventDrop` 인자    | `event`, `oldEvent`, `delta`, `revert`, `el`, `jsEvent`, `view`               | 같다. delta 모양도 같다(3.4)                                                                                                                                          | `chunks/fa1f8f07.d.ts:954-966`                                        |

---

## 설계에 주는 영향(명세가 정할 것)

1. **업무 막대를 끌면**: 소스대로면 시작과 끝이 함께 움직인다(기간 유지, 실측). 명세 문장은 "시작일과 마감을 같은 날수만큼 옮긴다"가 된다.
   - **시작일 없는 업무**는 FullCalendar 눈에는 마감 하루짜리 막대다. 끌면 마감만 옮기고 시작일은 계속 비워 둘지 정해야 한다. 그러려면 화면이 "원래 시작일이 있었는지"를 알아야 한다. 지금 `CalendarProject.start`는 `p.start ?? p.due`라 그 정보가 없으므로, 필드를 하나 더해야 한다.
2. **업무 막대 모서리를 끌면**: 끝 모서리는 마감을 바꾼다. 시작 모서리(`eventResizableFromStart`를 켰을 때)는 시작일을 바꾼다.
   - 시작일 없는 업무의 시작 모서리를 끌면 시작일이 **새로 생긴다**(실측 p2). 이것을 기능으로 볼지 막을지 정한다. 막으려면 `eventResizableFromStart`가 캘린더 단위라 일정별로 끌 수 없으므로, `eventAllow`에서 "원래 시작일이 없고 끝은 그대로인데 시작만 바뀐 범위"를 거절해야 한다.
   - 시작 모서리 조절을 아예 안 쓸 수도 있다.
3. **업무를 시간 칸으로 끌기**: 막을지 정한다. 막지 않으면 시각 일정 1시간짜리가 되어 기간이 사라진다. 막는 방법은 `eventAllow`에서 `span.allDay === false`를 거절하는 것이다(실측).
4. **할 일 옮기기의 뜻**:
   - 날짜 칸 사이 이동은 예정일 변경이다. 시간 칸 사이 이동은 예정일과 시각을 함께 바꾼다(30분 단위, `snapDuration`).
   - 시간 칸 → 종일 줄은 시각 지우기다. 종일 줄 → 시간 칸은 시각 정하기다. 둘 다 허용할지 정한다.
   - 월 뷰에서는 시각이 유지된다.
   - 마감 뒤로 옮기는 것은 ADR 0002에 따라 막지 않고 경고 점만 둔다.
5. **할 일의 길이**: 할 일은 시각만 있는 한 점인데, 시간 칸에는 기본 1시간 블록으로 그려진다. 보이는 길이를 정한다(`defaultTimedEventDuration`, `eventMinHeight`, `isShort` 모양). 할 일에는 `durationEditable: false`를 주어 손잡이를 없앤다(실측).
6. **무엇을 끌 수 있나**: 완료한 할 일, 완료한 업무 안의 할 일을 끌 수 있게 둘지 정한다. 막으려면 일정별 `editable: false`. 참고로 완료한 업무는 지금 캘린더에 나오지 않는다(`isOpenProject`로 거름).
7. **거절과 되돌리기**: 도메인이 거절하면 `info.revert()`. 확인 창을 띄울 경우(예: 시작일이 생기는 조절)도 취소면 `revert()`. 실행 취소(v2)는 우리 저장소의 이력으로 하고, FullCalendar의 `revert`와는 섞지 않는다.
8. **체크박스 영역**: 체크박스는 끌기 시작점에서 빼고(`onMouseDownCapture`), Space가 체크로 동작하게 한다(`onKeyDown`). 이 둘을 명세의 동작 규칙으로 적을지 정한다. Space 문제는 v1 버그로 따로 고칠 수도 있다.
9. **클릭과 끌기의 경계**: 5px(`eventDragMinDistance`) 이상 움직이면 끌기로 본다. 그때는 클릭(상세 열기, 체크)이 일어나지 않는다. 트랙패드에서 너무 예민하면 값을 올린다.
10. **보이는 범위 밖으로**: 끌기는 지금 그려진 날짜 안에서만 된다(주 뷰면 그 주). 다음 주로 옮기는 방법(상세 패널에서 날짜 고치기 등)을 명세에 적는다. 가장자리에서 자동으로 다음 주로 넘어가는 동작은 소스에서 찾지 못했다.
11. **v1 설정 고치기**: `now={today}`를 없애거나 함수로 바꾼다(1.4). 주·일 뷰는 높이를 정한다(1.5). 일 뷰에서 업무 중간 날의 남은 기간 표시(`isEnd`일 때만)를 어떻게 할지 정한다(2.3).
12. **끄는 동안의 모양**: 월 뷰와 종일 줄에서 끄는 복제본은 `body`에 붙어 `.tk-calendar` 범위의 CSS 변수를 받지 못한다(3.6). 구현 때 화면으로 확인하고, 필요한 값은 막대 요소에 직접(인라인) 둔다.

## 확인하지 못한 것

- **앱 본체에서의 동작**: 실측은 같은 패키지 버전을 쓴 시험 페이지에서만 했다. 앱의 `calendar.css`, 사이드바 레이아웃, 다크 모드는 넣지 않았다. 끄는 동안의 복제본이 실제로 어떻게 보이는지(색, 다크 모드의 `colorScheme`)는 스크린샷으로 보지 않았다.
- **트랙패드와 터치**: 마우스 이벤트만 보냈다. macOS 트랙패드의 클릭·끌기도 마우스 이벤트로 오므로 같을 것으로 보지만 확인하지 않았다. 터치(`longPressDelay` 1000ms) 경로도 시험하지 않았다.
- **테마 플러그인 없이 손잡이가 없는지**는 소스만 읽었다(3.7).
- **id 없는 일정을 다시 읽을 때의 깜빡임**, 같은 id 충돌은 소스만 읽었다(3.8).
- **"+n개 더보기" 팝오버와 체크박스 감싸개**가 함께 있을 때의 동작(4.2 대가).
- **뷰별 `height` 옵션**이 듣는지, 일정이 많을 때의 성능.
- **v7 GitHub 소스 원본(TS)**: 설치된 빌드 JS로만 확인했다. v6와의 비교에만 GitHub 소스(v6.1.15)를 썼다.
- `now` 고정값의 자정 넘김 동작(1.4 끝 문단)은 소스를 읽고 추론한 것이다.

## 참고 자료

공식 문서(v7):

- https://fullcalendar.io/docs/upgrading-from-v6
- https://fullcalendar.io/docs/react
- https://fullcalendar.io/docs/timegrid-view
- https://fullcalendar.io/docs/plugin-index
- https://fullcalendar.io/pricing
- https://fullcalendar.io/docs/event-dragging-resizing
- https://fullcalendar.io/docs/eventDrop
- https://fullcalendar.io/docs/eventResize
- https://fullcalendar.io/docs/eventAllow
- https://fullcalendar.io/docs/allDayMaintainDuration
- https://fullcalendar.io/docs/event-parsing
- https://fullcalendar.io/docs/now

설치된 소스(`node_modules/@fullcalendar/react/` 아래):

- `package.json`(exports, license), `LICENSE.md`
- `timegrid.d.ts`, `interaction.d.ts`, `locales/ko.js`
- `chunks/fa1f8f07.d.ts`: 옵션 설명, 콜백 인자 타입
- `chunks/05217201.js`: 기본값(2227), 일정 파싱(3061), 변경 적용(3324-3410), 일정 태그·키보드(4102)
- `chunks/614d83de.js`: PointerDragging(27), ElementMirror(295), FeaturefulElementDragging(819), EventDragging(1422), EventResizing(1784)
- `chunks/cf80de9d.js`: `isValidSegDownEl`(173), 일정 요소와 손잡이 렌더(578-660)
- `chunks/fead9d6f.js`: 버튼 글자(476), now 관리(678), 상호작용 등록(1911), EventClicking(1836)
- `chunks/b993ed88.js`(291), `chunks/572d1514.js`(50, 128): events prop 변경 처리와 id 재사용
- `chunks/896011a0.js`(72): timeGrid 플러그인과 뷰 기본값
- `chunks/9577d4c5.js`(964): 시간 칸 hit 계산
- `chunks/899c4946.js`(38-140): `eventAllow`·겹침·제약 검사
- `chunks/654ef2c1.js`: 내부 클래스 이름(해시)
- `themes/classic/index.js`, `themes/classic/theme.css`: 손잡이 클래스와 CSS
- `node_modules/@full-ui/headless-calendar/index.js`: `createDuration`(335), `diffDayAndTime`(38)

v6 비교:

- https://github.com/fullcalendar/fullcalendar/blob/v6.1.15/packages/interaction/src/interactions/EventDragging.ts

레포 안:

- `docs/spec-v1.md` 3.2, 7.1, 7.2
- `docs/adr/0002-deadline-on-project-scheduled-date-on-task.md`
- `src/renderer/src/views/CalendarView.tsx`, `calendar.css`
- `src/shared/domain/queries.ts`(`calendar()`), `src/renderer/src/app/useTasker.ts`(`dispatch`)
