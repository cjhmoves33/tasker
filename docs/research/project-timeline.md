# 업무 타임라인 실현 가능성 조사 (v3 준비)

- 조사일: 2026-12-11. [명세](../spec-v1.md) 5장의 v3 항목 "업무 타임라인"을 위한 사전 조사다. 정해진 것은 없다.
- 이 문서의 **업무 타임라인**은 여러 업무를 가로 시간축 위에 막대로 나란히 놓고 보는 화면이다(간트 차트 모양). 막대 하나가 업무 하나이고, 막대의 왼쪽 끝은 시작일, 오른쪽 끝은 마감이다.
- 이 문서에서만 쓰는 말이 있다. **옮기기**는 막대를 통째로 끌어 시작일과 마감을 함께 바꾸는 것이다. **늘이기**는 막대 한쪽 끝을 끌어 시작일이나 마감만 바꾸는 것이다.
- 근거는 1차 자료만 썼다. 공식 문서와 라이선스 원문, npm 레지스트리 메타데이터, 배포된 패키지 소스(jsDelivr로 파일만 받아 읽음), GitHub REST API다. 각 주장 끝의 대괄호는 [참고 자료](#참고-자료)의 기호다.
- 패키지는 프로젝트에 설치하지 않았다. `@fullcalendar/react-scheduler`만 tarball을 받아 임시 폴더에서 풀어 읽었다.
- 실측은 하나만 했다. 이미 설치된 MIT 범위의 FullCalendar로 "한 줄짜리 daygrid"를 띄워 봤다(4.1절).
- 문서와 소스에서 읽어 낸 추론은 "(추론)"으로 표시했다. 라이선스 해석은 법률 판단이 아니다.

## 요약

- **명세 7.3의 문장은 방향은 맞고 내용은 틀렸다.** 타임라인이 FullCalendar Premium 범위인 것은 맞다. 하지만 Premium은 "유료(AGPL 또는 상용)"가 아니라 **세 라이선스 중 하나를 고르는 구조**다. 상용(유료), CC BY-NC-ND 4.0(무료, 비상업), AGPLv3(무료, 오픈소스)이다 [F1][F9].
- **혼자 쓰는 업무용 앱에 딱 맞는 무료 길은 없다.** FullCalendar는 무료 비상업 라이선스를 "등록된 비영리 단체"로 한정한다. AGPL은 "프런트엔드와 백엔드가 모두 AGPL인 오픈소스 프로젝트"용이라고 설명한다 [F1]. AGPL 원문만 보면 배포하지 않는 사적 사용에는 조건이 없다 [L1]. 그래도 FullCalendar가 밝힌 취지와 어긋난다(추론). 상용은 **$480부터**이고 한 번 사면 계속 쓸 수 있다 [F2][F3]. 다만 약관의 라이선스 모델이 "호스팅하는 웹 애플리케이션"이라 로컬 Electron 앱이 들어가는지는 문의가 필요하다 [F4].
- **키 없이 쓰면 화면 왼쪽 아래에 경고 띠가 뜬다.** 키 검사는 네트워크 없이 소스 안에서 한다. fullcalendar.io 주소가 아니면 띠를 숨기지 않는다 [F9].
- **무료 대안은 쓸 만하다.** 관리가 활발한 MIT 계열은 frappe-gantt, SVAR React Gantt(핵심 MIT), vis-timeline(Apache-2.0 또는 MIT), DHTMLX Gantt Community(2026-06의 10.0부터 GPL에서 MIT로 바뀜), dnd-timeline(MIT, 헤드리스)이다. 다섯 다 옮기기와 늘이기를 한다. 다만 **"오늘 선"과 "묶음"이 무료판에서 빠진 경우가 있다.** SVAR와 DHTMLX는 둘 다 PRO 기능이다 [S1][S3][D1].
- **이미 설치된 MIT daygrid로 흉내 내는 것은 부족하다.** `duration: { days: 56 }`인 dayGrid 뷰는 실제로 한 줄 56칸으로 그려지고, 끌기와 늘이기도 됐다(실측). 하지만 업무가 한 줄씩 놓이지 않고 빈자리에 포개진다. 끌고 나면 다른 막대의 층이 바뀐다. 가로 스크롤(`dayMinWidth`)은 Premium `scrollgrid`가 있어야 한다 [F10].
- **직접 그리기는 데이터가 단순해서 해 볼 만하다.** 업무는 날짜 단위(시작일·마감)뿐이고 수십 개 규모다. Astryx `Grid`·`GridSpan`으로 칸을 나누고, 끌기는 직접 만들거나 dnd-timeline의 훅을 빌린다. 테마는 Astryx 토큰을 그대로 쓴다.

---

## 1. 명세 7.3의 문장은 지금도 맞나

> 업무 타임라인(v3)은 FullCalendar에서 유료(AGPL 또는 상용) 범위다. v3 때 다시 판단한다. (`docs/spec-v1.md` 7.3)

| 문장의 부분                         | 지금 사실                                                                                          | 근거                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 타임라인은 FullCalendar의 별도 범위 | 맞다. `timeline`(리소스 없음)과 `resource-timeline` 둘 다 Premium이다                              | [F7] 플러그인 표의 Premium 표시, [F8] "It's part of FullCalendar Premium" |
| "유료"                              | 반만 맞다. 상용 라이선스만 유료다. AGPLv3와 CC BY-NC-ND는 돈을 내지 않는다                         | [F1], [F9] `LICENSE.md`                                                   |
| "AGPL 또는 상용"                    | 빠진 것이 있다. 세 번째로 CC BY-NC-ND 4.0이 있다. 무료 평가판도 이 라이선스로 기한 없이 쓸 수 있다 | [F9] `LICENSE.md`, [F6] "Free Trial"                                      |
| (v6 시절 GPL 키)                    | v7에서 GPL 대신 AGPL이 들어왔다. v6의 `'GPL-My-Project-Is-Open-Source'` 키는 v7에서 듣지 않는다    | [F1] "As of v7, AGPLv3 replaces GPLv3", [F5] "The Old GPL Key"            |

고쳐 쓴다면 이렇게 된다. "업무 타임라인은 FullCalendar Premium 범위다. Premium은 상용(유료)·CC BY-NC-ND(비상업)·AGPLv3 중 하나를 고르는 라이선스이고, 혼자 쓰는 업무용 로컬 앱에 그대로 맞는 것은 없다."

---

## 2. FullCalendar Premium (타임라인)

### 2.1 패키지와 가져오기

- 패키지는 `@fullcalendar/react-scheduler` 7.1.5(2026-11-12)다. 하위 경로로 `./timeline`, `./resource-timeline`, `./resource-timegrid`, `./resource-daygrid`, `./scrollgrid`, `./adaptive`를 내보낸다 [F9] `package.json`의 `exports`.
- peer 의존성은 `"@fullcalendar/react": "7.1.5"`로 **버전이 정확히 같아야** 한다 [F9]. 지금 앱의 `@fullcalendar/react`도 7.1.5다.
- npm 메타데이터의 `license`는 `"SEE LICENSE IN LICENSE.md"`다. 압축을 푼 크기는 398KB이고, JS 청크는 359KB(압축 전)다 [F9].
- README의 예시는 이렇다 [F9] `README.md`.

```jsx
import resourceTimelinePlugin from '@fullcalendar/react-scheduler/resource-timeline'
<FullCalendar plugins={[classicThemePlugin, interactionPlugin, resourceTimelinePlugin]}
  initialView='resourceTimelineWeek' schedulerLicenseKey='YOUR-LICENSE-KEY' … />
```

- v6의 `@fullcalendar/timeline`, `@fullcalendar/resource-timeline` 같은 개별 패키지는 v7과 함께 설치하지 말라고 README에 적혀 있다(npm에는 6.1.22가 남아 있다).

### 2.2 라이선스 세 가지

`LICENSE.md` 원문은 이렇다 [F9].

> FullCalendar Premium is tri-licensed, meaning you must choose one of three licenses to use.
>
> - Commercial License (a paid license, intended for commercial use)
> - Creative Commons Non-Commercial No-Derivatives (intended for trial and non-commercial use)
> - AGPLv3 License (intended for open-source projects)

| 라이선스        | 누가 쓰나 (공식 설명)                                                                                                                                                                                                                                                                                               | 키                                               | 비용          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------- |
| 상용            | "For-profit companies and individuals intending to use FullCalendar Premium for commercial use must purchase a commercial license." 소스 수정은 되고, 수정본 재배포는 안 된다 [F1]                                                                                                                                  | 구매하면 받는 키                                 | $480부터 [F2] |
| CC BY-NC-ND 4.0 | "Registered non-profit organizations … are able to use FullCalendar Premium with a free, non-commercial license. Governmental entities and universities are not covered" [F1]. 평가판도 이 라이선스로 "for an unlimited amount of time" 쓸 수 있지만 "nor use in commercial production websites or products"다 [F6] | `'CC-Attribution-NonCommercial-NoDerivatives'`   | 무료          |
| AGPLv3          | "Open-source projects whose frontend and backend are fully AGPLv3-compliant"용이다. "If any part of your project is closed source, this license doesn't fit" [F1]                                                                                                                                                   | `'AGPL-My-Frontend-And-Backend-Are-Open-Source'` | 무료          |

### 2.3 이 앱에 대입하면

Tasker는 원격 저장소가 없는 비공개 레포이고, `package.json`이 `"private": true`이며 라이선스 파일이 없다. 사용자 한 명이 업무에 쓰는 로컬 Electron 앱이다.

- **CC BY-NC-ND**: 맞지 않는다고 본다(추론). FullCalendar는 무료 비상업 라이선스를 등록된 비영리 단체로 한정했다 [F1]. CC의 정의로도 NonCommercial은 "not primarily intended for or directed towards commercial advantage or monetary compensation"이다 [L2]. 회사 업무에 쓰는 도구가 여기에 드는지는 애매하다.
- **AGPLv3**: 원문과 FullCalendar의 설명이 다른 방향을 가리킨다.
  - 원문 2조: "You may make, run and propagate covered works that you do not convey, without conditions so long as your license otherwise remains in force." [L1]
  - 원문 0조: "To "convey" a work means any kind of propagation that enables other parties to make or receive copies." [L1]
  - 원문 13조(네트워크 조항)는 "all users interacting with it remotely through a computer network"에게 소스를 줄 의무다 [L1]. 로컬 앱을 혼자 쓰면 원격 사용자가 없다.
  - 그래서 원문만 보면, 남에게 주지 않고 혼자 쓰는 동안에는 소스를 공개할 의무가 생기지 않는다(추론).
  - 하지만 FullCalendar는 이 길을 "open-source projects"용이라고 설명하고, 키 문자열 자체가 "My-Frontend-And-Backend-Are-Open-Source"라고 선언한다 [F1]. 레포가 비공개인 채로 이 키를 넣는 것은 판매자가 밝힌 취지와 어긋난다(추론).
  - Tasker 소스를 AGPLv3로 내놓으면(공개 여부와 별개로 라이선스를 AGPL로 정하면) 깔끔해진다(추론). 이것은 사용자가 정할 일이다.
- **상용**: 돈을 내면 가장 분명하다. 다만 두 가지를 확인해야 한다.
  - 약관 4조 a)의 라이선스 모델은 "Assembling the Software into one or more Products owned and produced by Licensee hosted as Web Applications. Web Applications must be either (i) hosted by Licensee or (ii) distributed in obfuscated or minified form to be hosted by 3rd Parties."다 [F4]. 구매 화면도 "For websites and web applications that you host"라고 쓴다 [F3]. 로컬 Electron 앱이 여기에 드는지는 약관에 없다. 2조의 Product 정의에는 "computer programs"가 들어 있다 [F4]. sales@fullcalendar.io에 물어야 한다.
  - 회사 돈으로 사는지, 개인이 사는지도 정해야 한다. 약관의 Licensee는 "either an individual or a Legal Entity"다 [F4].

### 2.4 키 검사와 경고 띠 (소스)

`@fullcalendar/react-scheduler` 7.1.5의 `chunks/b7851296.js`에서 읽었다 [F9].

- 정해진 키 두 개(`'AGPL-My-Frontend-And-Backend-Are-Open-Source'`, `'CC-Attribution-NonCommercial-NoDerivatives'`)는 그대로 통과한다(9-12줄, 54-56줄).
- 구매 키는 `^(\d+)-fcs-(\d+)$` 모양이고, 뒤쪽 숫자를 구매 시각(유닉스 초)으로 읽는다. 구매 시각이 이 버전의 출시일(`premiumReleaseDate: '2026-11-12'`)보다 372일(`365 + 7`) 넘게 앞서면 `'outdated'`다(6줄, 57-69줄, 출시일 값은 462줄). 그래서 구매 후 1년 안에 나온 버전까지만 띠 없이 쓸 수 있다. 가격 페이지의 "you may perpetually use the last version released before your license expired"와 맞는다 [F2].
- 키가 없거나 틀리면 "Your license key is invalid. More info"를, 오래됐으면 "Your license key is too old to work with this version."을 뷰 왼쪽 아래에 띄운다(13-49줄, 466줄의 `viewContainerAppends`로 뷰에 붙는다). 숨기기 어렵게 팝오버와 같은 클래스를 쓴다고 주석에 적혀 있다.
- 주소가 `fullcalendar.io`이거나 `/examples/*.html`이면 띠를 숨긴다(71-73줄, `isImmuneUrl`). Electron의 앱 주소는 해당하지 않는다(추론).
- 이 패키지 안의 `fetch`는 리소스 피드를 부르는 코드뿐이다(`chunks/9b17bf20.js`). **키 검사는 네트워크를 쓰지 않는다.** 인터넷 없이 동작한다는 앱 원칙과 부딪히지 않는다.
- 문서도 같은 말을 한다. 오래된 키는 "the expiration of the 1-year free upgrade policy" 때문이다 [F5].

### 2.5 가격

- 가격 페이지: Premium은 "Starting at $480", "Timeline and resource views", "Email support, 2 tickets a month", "1–10 developers, renew at 50%"다 [F2].
- 구매 화면: "Perpetual use of license", "Includes 1 year of email support and upgrades", "One-time payment"다 [F3].
- 갱신: 만료 전 갱신은 기본가의 50% 할인, 만료 후는 25% 할인이다. 갱신하지 않아도 만료 전 마지막 버전은 계속 쓸 수 있다 [F2].
- 개발자 수별 가격은 구매 화면이 서버에서 불러온다. 확인하지 못했다(아래 "확인 못 한 것").
- 참고로 약관의 업그레이드 기간은 "within or before the 365 days that follow the Effective Date"다 [F4].

### 2.6 이 앱에 쓸 때의 모양 (문서와 타입에서 읽음)

- **한 업무를 한 줄에** 놓으려면 `resource-timeline`을 쓴다. 업무 하나를 리소스 하나로, 막대 하나를 그 리소스의 일정으로 넘긴다(추론). 리소스 없는 `timeline` 뷰는 일정이 겹칠 때만 포갠다 [F7].
- **리스트별 묶음**: `resourceGroupField`가 "groups resources by the value of this resource field, with a header row above each group"이다 [F9] `chunks/dafe904f.d.ts:247-252`. 리소스에 리스트 이름을 넣으면 된다(추론).
- **다른 줄로 옮기지 못하게**: `eventResourceEditable`(`dafe904f.d.ts:223-228`). 꺼 두면 막대를 다른 업무 줄로 끌 수 없다.
- **기간**: `timelineDay/Week/Month/Year`가 있고, 길이를 바꾸려면 `duration`을 준 사용자 정의 뷰를 만든다 [F8]. 줄이 많으면 `virtualization`이 있다 [F8].
- **끌기**: 기존 `interaction` 플러그인과 `editable`, `eventDrop`, `eventResize`를 그대로 쓴다 [F8](관련 옵션 목록). v2 캘린더에서 정리한 끌기 규칙(`docs/research/fullcalendar-week-day-drag.md` 3장)을 다시 쓸 수 있다(추론).
- **테마**: Premium 뷰도 `@fullcalendar/react`의 classic 테마를 쓴다(README 예시) [F9]. 그래서 `calendar.css`에서 이미 Astryx 토큰에 이어 둔 `--fc-classic-*` 변수가 그대로 먹을 것이다(추론, 테스트 안 함).
- **한국어**: 이미 쓰는 `locales/ko`를 그대로 쓴다.

---

## 3. 무료 대안

### 3.1 고른 기준과 뺀 것

npm과 GitHub에서 "timeline·gantt + React에서 쓸 수 있음 + 무료 라이선스"로 찾았다. 조회한 날은 2026-12-11이다 [R1][R2][G].

| 패키지                       | latest 태그       | 그 버전 날짜 | 라이선스(npm)       | GitHub 별 / 열린 이슈·PR / 마지막 push |
| ---------------------------- | ----------------- | ------------ | ------------------- | -------------------------------------- |
| frappe-gantt                 | 1.2.2             | 2026-02-25   | MIT                 | 6,169 / 81 / 2026-06-18                |
| @svar-ui/react-gantt         | 2.8.5             | 2026-12-04   | MIT                 | 221 / 19 / 2026-12-04                  |
| vis-timeline                 | 8.6.0             | 2026-12-06   | (Apache-2.0 OR MIT) | 2,590 / 314 / 2026-12-10               |
| dhtmlx-gantt                 | 10.1.1            | 2026-12-02   | MIT                 | 1,873 / 7 / 2026-12-02                 |
| dnd-timeline                 | 3.1.1             | 2026-05-16   | MIT                 | 252 / 5 / 2026-08-24                   |
| react-calendar-timeline (뺌) | **0.30.0-beta.4** | 2025-10-29   | MIT                 | 2,166 / 24 / 2026-11-18                |
| gantt-task-react (뺌)        | 0.3.9             | 2022-07-10   | MIT                 | –                                      |

- GitHub의 `open_issues_count`는 열린 PR도 함께 센다.
- **뺀 것과 이유**
  - react-calendar-timeline: `latest` 태그가 베타(0.30.0-beta.4)이고, `beta` 태그는 0.30.0-beta.19(2026-07-24)다. README 머리에 "⚠️ HELP WANTED … see if you can help maintain this library"가 있다 [R1]. peer 범위 `"^18 || ^19.0.0-rc-66855b96-20241106"`는 React 19.3.1을 받아 준다(npm의 semver로 확인). 막대 그리기를 직접 맡길 수 있는 `itemRenderer`와 `TodayMarker`가 있어 기능은 맞는다. 관리가 불안해서 뺐다.
  - gantt-task-react: 마지막 릴리스가 2022-07-10이다. peer `react: ^18.0.0`은 React 19.3.1을 받아 주지 않는다(semver로 확인) [R2].
  - @wamra/gantt-task-react: peer에 `@mui/material ^6.1.0`이 있다. 마지막 릴리스는 2024-11-30이다 [R2].
  - planby: npm `license`가 "Custom License"다 [R2].
  - Bryntum, Highcharts Gantt, Mobiscroll 같은 상용 제품은 보지 않았다.

### 3.2 frappe-gantt 1.2.2 (MIT)

- **라이선스**: `license.txt`가 "The MIT License (MIT) Copyright (c) 2024 Frappe Technologies Pvt. Ltd."다 [P1].
- **크기**: 의존성 0개. `dist/frappe-gantt.es.js` 64KB, `dist/frappe-gantt.css` 6.8KB다(압축 전) [P1].
- **React**: React에 묶이지 않은 일반 JS다. `new Gantt(el, tasks, options)`로 만들고 `.refresh`, `.update_task`로 고친다 [P1] README. React 19에서는 `ref`와 `useEffect`로 감싸 쓴다(추론).
- **끌기**: 막대 양끝에 손잡이(`.handle.left`, `.handle.right`)가 있어 옮기기와 양쪽 늘이기를 한다. 놓으면 `on_date_change(task, start, end)`를 부른다. `end`는 끝 시각에서 1초를 뺀 값이다(`trigger_event("date_change", [task, start, add(end, -1, "second")])`) [P1] `dist`. `snap_at`(기본 `1d`)으로 붙는 간격을 정한다. `readonly_progress`로 진행률 끌기를 끌 수 있다 [P1] README.
- **묶음**: 줄 하나에 업무 하나다. 리스트별 머리줄 같은 묶음은 없다 [P1] README 옵션 표.
- **오늘**: `scroll_to: 'today'`(기본), `today_button`, CSS 변수 `--g-today-highlight`가 있다 [P1].
- **테마**: `--g-bar-color`, `--g-border-color`, `--g-header-background`, `--g-weekend-highlight-color` 같은 `--g-*` 변수 약 20개가 있고, 다크는 `html[data-theme=dark]`에서 값을 바꾼다 [P1] `dist/frappe-gantt.css`. `calendar.css`처럼 화면 범위 클래스 안에서 Astryx 토큰으로 이을 수 있다(추론). 막대별로 `color`, `custom_class`를 줄 수 있다 [P1] `dist`.
- **한국어**: `language` 옵션은 `Intl.DateTimeFormat`으로 달 이름만 바꾼다 [P1] `dist`의 `format()`. "Today" 버튼과 "Mode" 고르개 글자는 영어로 박혀 있다. 둘 다 끌 수 있다(`today_button`, `view_mode_select`).
- **쉬는 날**: `holidays`, `ignore`, `is_weekend`로 주말·공휴일을 칠하거나 뺄 수 있다 [P1] README.

### 3.3 SVAR React Gantt 2.8.5 (핵심 MIT, PRO 유료)

- **라이선스**: `license.txt`가 "MIT License … Copyright (c) 2025 XB Software Sp. z o.o"다 [S1]. 일부 기능은 유료 PRO판에 있다.
- **크기**: `dist/index.es.js` 133KB, `dist/index.css` 45KB다. 의존성은 `@svar-ui/*` 16개와 `date-fns` 3.6.0(고정)이다 [S1]. 앱은 `date-fns` ^4.4.0을 쓰므로 두 벌이 들어갈 것이다(추론).
- **React**: React로 쓴 컴포넌트다. peer는 `react >=18`이고 README가 "React 19 compatibility"를 내세운다 [S1].
- **끌기**: `drag-task` 액션이 `left`(옮긴 픽셀)와 `width`(늘인 픽셀)를 넘긴다. 핸들러에서 `false`를 돌려주면 막는다 [S4].
- **묶음**: 무료판에 "Hierarchical view of subtasks"가 있다. 리스트를 상위 작업(summary)으로, 업무를 그 아래로 두면 묶음처럼 보인다(추론). PRO에만 있는 것은 "Task grouping"이다 [S1] README.
- **오늘**: 세로 표시선(`markers`)은 "The functionality is available in PRO Edition only"다 [S3]. 무료판의 `highlightTime(date, unit)`은 날짜 칸에 CSS 클래스를 붙인다 [S1] `types/index.d.ts`. 이것으로 오늘 칸을 칠할 수는 있다(추론).
- **테마**: Willow·WillowDark 테마가 있고, `--wx-gantt-task-color` 같은 `--wx-*` 변수로 바꾼다 [S2]. `dist/index.css`에서 서로 다른 `--wx-*` 변수 120개를 셌다.
- **한국어**: 사전이 없다. `@svar-ui/core-locales` 2.6.3에는 cn·de·en·es·fr·it·ja·pt·ru, `@svar-ui/gantt-locales` 2.8.4에는 cn·en만 있다 [S5]. 직접 번역 객체를 만들어야 한다.
- 표 머리줄(grid), 편집 폼, 도구 막대까지 함께 오는 "완성된 간트"라서 Astryx 화면과 겉모습이 다르다(추론).

### 3.4 vis-timeline 8.6.0 (Apache-2.0 또는 MIT)

- **라이선스**: `LICENSE.md`가 "This work is dual-licensed under Apache-2.0 and MIT. You can choose between one of them"이고 `SPDX-License-Identifier: Apache-2.0 OR MIT`다 [V1].
- **크기**: peer 빌드 `peer/esm/vis-timeline-graph2d.min.js` 428KB, 의존성까지 묶은 standalone 빌드 555KB, CSS 20KB다(압축 전, Graph2D 포함) [V1]. peer 의존성은 `moment`, `vis-data`, `vis-util`, `@egjs/hammerjs` 등 9개다 [V1] `package.json`.
- **moment**: 날짜 표기와 로캘을 moment에 기댄다 [V2] Localization. moment 문서는 "Moment.js is a legacy project in maintenance mode."라고 쓴다 [V3]. 앱은 date-fns와 temporal-polyfill을 쓴다.
- **React**: React에 묶이지 않은 일반 JS다(`new Timeline(container, items, options)`) [V1] README.
- **끌기**: `editable.updateTime`이 "items can be dragged to another moment in time"이다 [V2]. 기간 항목은 고르면(또는 `itemsAlwaysDraggable.range`) 양끝에 `vis-drag-left`/`vis-drag-right` 손잡이가 붙는다 [V1] `peer/esm` 소스의 `_repaintDragLeft`. `onMove`(놓은 뒤)와 `onMoving`(끄는 중) 콜백이 있다. `snap` 함수로 붙는 간격을 바꾼다 [V2]. `editable.updateGroup`을 끄면 다른 줄로 옮기지 못한다.
- **묶음**: `groups`가 줄이고, `nestedGroups`로 "Nested groups will appear under this nesting group"이다 [V2]. 리스트 → 업무 두 단계를 그대로 그릴 수 있다(추론).
- **오늘**: `showCurrentTime`(기본 `true`) "Show a vertical bar at the current time"이다 [V2].
- **테마**: CSS 변수가 없다(`styles/vis-timeline-graph2d.css`에서 `var(--` 0개). "All parts of the Timeline have a class name and a default css style. The styles can be overwritten"이라서 `.vis-item` 같은 클래스를 덮어써야 한다 [V2] Styles.
- **한국어**: 자체 글자 세 개(current, time, deleteSelected)의 사전에 ko가 없다. 소스의 표에는 en·it·nl·de·fr·es·uk·ru·pl·pt·tr·ja·lt·sv·nb·nn이 있다 [V1] `peer/esm`. `locales` 옵션으로 추가할 수 있다 [V2]. 날짜 글자는 moment의 ko 로캘을 불러와야 한다.

### 3.5 DHTMLX Gantt Community 10.1.1 (MIT, PRO 유료)

- **라이선스**: `LICENSE.md`가 "The MIT License (MIT) Copyright (c) 2026 XB Software"다 [D1]. 10.0.0의 변경 기록에 "the free edition is now distributed under the MIT license (replacing the former GPL distribution)"이 있다 [D1] `whatsnew.md`. 10.0.0은 2026-06-11에 나왔고, 9.1.4까지의 npm `license`는 `GPL-2.0`이다.
- **크기**: `codebase/dhtmlxgantt.js` 1.12MB, `dhtmlxgantt.es.js` 1.46MB, CSS 209KB다(압축 전) [D1]. 다섯 후보 중 가장 크다.
- **React**: 기성 React 컴포넌트(`ReactGantt`)는 PRO판이다. Community판은 "integrates via the standard wrapper patterns"다 [D1] README.
- **끌기**: "Drag-and-drop scheduling - move task bars to reschedule; resize bars to change duration" [D1] README.
- **묶음·오늘**: 표에서 "Grouping"과 "Timeline markers / today line"은 Community ✗, PRO ✓다 [D1] README. 상위 작업(summary task) 트리는 Community에 있다.
- **테마**: 서로 다른 `--dhx-gantt-*` 변수 221개가 CSS에 있다 [D1] `codebase/dhtmlxgantt.css`. 스킨이 여러 개다.
- **한국어**: 내장 로캘 표에 `kr`이 있다("1월", "일요일", "새 작업" …) [D1] `codebase/dhtmlxgantt.es.js`.
- **주의**: PDF·PNG·Excel 내보내기는 "via the DHTMLX online export service"다 [D1] README. 인터넷 없이 동작 원칙과 맞지 않으므로 쓰지 않는다.

### 3.6 dnd-timeline 3.1.1 (MIT, 헤드리스)

- **라이선스**: npm `license`가 MIT이고, 저장소 라이선스도 MIT다 [N1][G]. 패키지 안에는 라이선스 파일이 따로 없다.
- **모양**: "A headless timeline library, based on dnd-kit"이다. "contains 0 styling, aside from functional styling (position, z-index, etc.)" [N1] README. `useItem`, `useRow` 같은 훅이 위치 스타일만 주고, 화면은 우리가 그린다.
- **크기**: `dist/index.mjs` 27KB(압축 전). 의존성은 `@dnd-kit/core` ^6.1.0, `@dnd-kit/utilities`, `resize-observer-polyfill`이다 [N1].
- **React**: 발행된 `package.json`에 `peerDependencies`가 없다. README는 react를 peer로 설치하라고 쓴다 [N1]. `@dnd-kit/core` 6.3.1의 peer는 `react >=16.8.0`이다 [N2]. 그래서 React 19와 부딪히지 않는다(추론).
- **끌기**: dnd-kit의 끌기로 옮기고, `useItem`의 `onResizeStart/Move/End`와 `resizeHandleWidth`로 늘인다. `rangeGridSize`로 칸에 붙인다 [N1] `dist/index.d.ts`. dnd-kit은 키보드 센서가 있으므로 키보드 끌기를 붙일 여지가 있다(추론, 확인 안 함).
- **묶음·오늘**: 줄(row)이 기본 단위이고, 겹치는 항목은 그 줄 안에서 포갠다. "Time Cursor: An optional time cursor indicating the current time"이 있다 [N1] README. 리스트 머리줄은 우리가 그린다.
- **테마**: 우리가 Astryx 컴포넌트와 토큰으로 그리므로 다섯 후보 중 가장 잘 맞는다(추론).
- **관리 상태**: 별 252개의 작은 프로젝트다. 기반인 `@dnd-kit/core`의 마지막 릴리스는 6.3.1(2024-12-05)이다 [N2].
- **한국어**: 글자를 그리지 않으므로 해당 없음. 날짜 글자는 date-fns ko로 우리가 쓴다.

---

## 4. 라이브러리 없이 그리기

### 4.1 이미 설치된 MIT daygrid를 한 줄로 늘이기 (실측)

- **소스**: daygrid는 뷰 길이의 단위가 `year|month|week`일 때만 주마다 줄을 바꾼다. `duration: { days: N }`이면 단위가 `day`라서 **N칸짜리 한 줄**을 만든다 [F10] `chunks/2e5357d6.js:2616-2622`(`buildDayTableModel`), `:150-172`(`DayTableModel`).
- **테스트 방법**: 이전 조사와 같은 방식이다. 임시 폴더에 테스트 페이지를 만들어 레포의 `node_modules`(FullCalendar 7.1.5, React 19.3.1, Astryx 0.7.21)로 묶고, Electron 45.6.2로 띄워 `webContents.sendInputEvent`로 끌었다. 앱 코드는 고치지 않았다. 파일은 `/private/tmp/claude-501/s/077121798322/scratchpad/fc2/`에 있다(임시 폴더라 지워질 수 있다).
  - 설정: `views={{ span: { type: 'dayGrid', duration: { days: 56 } } }}`, `initialDate="2026-11-30"`, `dayMaxEvents={false}`, `eventOrder="order"`, `editable`, `eventResizableFromStart`, 폭 1100px.
  - 데이터: 업무 6개. `end = 마감 + 1일`로 넘겼다(v1과 같음).
- **결과**

```
날짜 칸 56개, 줄 1개 (2026-11-30 ~ 2027-01-24)
칸 폭 19px → 머리말은 요일 한 글자("월" "화" …), 날짜 숫자는 안 보임
막대가 3층으로 포개짐:
  1층  A(11-30~12-18)                    B(12-21~01-08)
  2층    F(12-01~12-04)  C(12-07~12-31)          E(01-04~01-20)
  3층                 D(마감 12-15, 시작일 없음 → 하루짜리)
C를 3칸 옮김   → eventDrop delta 3일, 12-10 ~ 01-03 로 저장
C 끝을 2칸 늘임 → eventResize endDelta 2일, 마감 01-05 로 저장
그 뒤 E가 2층 → 3층으로 내려감
```

- **판단**
  - 옮기기와 늘이기는 지금 캘린더와 같은 코드로 된다.
  - 하지만 **업무 하나가 한 줄을 차지하지 않는다.** 겹치지 않는 업무는 같은 층을 나눠 쓰고(A와 B), 다른 업무를 끌면 층이 바뀐다(E). 업무 이름을 왼쪽에 줄 맞춰 둘 수 없다.
  - **가로 스크롤이 없다.** `dayMinWidth`는 "Requires the premium scrollgrid plugin"이고 [F10] `chunks/fa1f8f07.d.ts:2910-2914`, 플러그인이 없으면 `RangeError('dayMinWidth requires the scrollgrid plugin …')`를 던진다 [F10] `chunks/cb566841.js:334-340`. 그래서 기간을 늘리면 칸이 계속 좁아진다. 캘린더를 넓은 상자에 넣고 바깥에서 스크롤하는 방법은 테스트하지 않았다.
  - 업무마다 FullCalendar를 하나씩(머리말 없이) 쌓으면 한 줄씩 놓을 수 있다(추론). 업무 수십 개면 캘린더 수십 개라 무겁고, 테스트하지 않았다.
- **여러 주 daygrid**(지금 월 뷰나 `duration: { weeks: 8 }`)는 주마다 줄이 바뀌어 막대가 끊긴다. 이것은 지금 캘린더 월 뷰와 같은 모양이라 타임라인이 아니다.

### 4.2 Astryx로 직접 그리기

- Astryx에는 타임라인·간트 컴포넌트가 없다. `npx astryx search timeline`과 `discover timeline`·`discover gantt`에 해당 패키지가 나오지 않았다 [A1].
- 가장 가까운 것은 페이지 템플릿 `dashboard-progress`의 "milestone Gantt with a "today" marker"다 [A1]. 들여다보니 Recharts(`BarChart layout="vertical"`)로 투명한 앞 막대와 색 막대를 쌓아 그리고, `ReferenceLine`으로 오늘 선을 긋는다. **보기 전용이고 끌기가 없다.** Recharts는 MIT, 3.11.3, peer `react … ^19.0.0`이다 [R3]. 지금 앱에는 설치돼 있지 않다.
- 끌기까지 하려면 칸을 직접 나눈다. Astryx `Grid`는 `columns`에 숫자를 주면 "exactly N columns at every width"이고, `GridSpan`은 `columns`로 칸 수만큼 걸친다 [A1]. `GridSpan`에는 시작 칸을 정하는 prop이 없어서 `style`로 `gridColumnStart`를 줘야 한다(추론, 테스트 안 함). AGENTS.md는 `<div>`를 쓰지 말고 컴포넌트와 토큰으로 그리라고 한다.

직접 만들 때 드는 것(추론):

```
화면    날짜 머리줄(달·주·일), 리스트 머리줄 + 업무 줄, 막대(이름·남은 기간), 오늘 선, 주말·공휴일 칸
범위    보이는 기간 고르기(몇 주 ~ 몇 달), 가로 스크롤과 머리줄 고정, 오늘로 이동
끌기    포인터로 옮기기·양끝 늘이기, 하루 폭에 붙이기, 끄는 중 미리보기,
        놓으면 dispatch → 도메인이 거절하면(start-after-due 등) 되돌리기, 실행 취소(history.ts)
접근성  키보드로 옮기기·늘이기(예: 화살표), 막대의 접근 가능한 이름
데이터  시작일 없는 업무의 막대 모양, 완료한 업무 표시 여부
```

- 끌기만 남에게 맡기려면 dnd-timeline(3.6절)의 `useItem`·`useRow`를 쓴다. 그러면 위 목록의 "끌기" 줄 대부분과 "범위"의 붙이기가 해결되고, 화면은 Astryx로 그린다(추론).
- 이 앱의 데이터는 날짜 단위다. 업무는 `start: ISODate | null`, `due: ISODate`, `areaId`(리스트)만 가진다(`src/shared/domain/types.ts:10-21`). 시각 단위 끌기나 의존선은 필요 없다. 그래서 직접 그리기의 범위가 크지 않다(추론).

---

## 5. 비교 표

"맞음 정도"는 이 앱의 조건(혼자 쓰는 로컬 앱, 업무 수십 개, 날짜 단위, Astryx 토큰, 인터넷 없음)에 대한 판단이고 추론이다.

| 후보                   | 라이선스                           | 비용                    | 옮기기·늘이기          | 리스트별 묶음               | 오늘 선               | 테마(Astryx 토큰)                     | 한국어                          | 관리 상태               | 크기 감(압축 전)               | 맞음 정도                  |
| ---------------------- | ---------------------------------- | ----------------------- | ---------------------- | --------------------------- | --------------------- | ------------------------------------- | ------------------------------- | ----------------------- | ------------------------------ | -------------------------- |
| FullCalendar Premium   | 상용 / CC BY-NC-ND / AGPLv3 중 택1 | 상용 $480~, 나머지 무료 | 됨(기존 interaction)   | `resourceGroupField`        | `nowIndicator`(기존)  | 기존 `calendar.css` 변수 재사용(추론) | ko 로캘 있음                    | 활발(7.1.5, 2026-11-12) | 359KB 청크 추가                | 기능 최고. 라이선스가 걸림 |
| frappe-gantt           | MIT                                | 무료                    | 됨(양끝 손잡이)        | 없음                        | 오늘 칸 강조          | `--g-*` 변수 약 20개                  | 달 이름만(Intl), 일부 영어 고정 | 보통(2026-02 릴리스)    | 64KB + CSS 7KB, 의존성 0       | 가볍고 단순. 묶음 없음     |
| SVAR React Gantt       | MIT (PRO 유료)                     | 무료                    | 됨(`drag-task`)        | 상위 작업 트리로 흉내       | PRO. 무료는 칸 칠하기 | `--wx-*` 변수 120개                   | 없음(직접 번역)                 | 활발(2026-12)           | 133KB + CSS 45KB + 의존성 17개 | 쓸 만함. 겉모습이 다름     |
| vis-timeline           | Apache-2.0 또는 MIT                | 무료                    | 됨(고르면 양끝 손잡이) | `nestedGroups`              | `showCurrentTime`     | 변수 없음, 클래스 덮어쓰기            | moment ko + 글자 3개 직접       | 활발(2026-12)           | 428KB + moment 등 peer 9개     | 기능은 맞음. 무겁고 moment |
| DHTMLX Gantt Community | MIT (10.0부터, PRO 유료)           | 무료                    | 됨                     | Grouping은 PRO, 트리는 무료 | PRO                   | `--dhx-gantt-*` 변수 221개            | `kr` 내장                       | 활발(2026-12)           | 1.1~1.5MB + CSS 209KB          | 과함. 오늘 선 없음         |
| dnd-timeline + Astryx  | MIT                                | 무료                    | 됨(훅)                 | 직접 그림                   | 시간 커서 있음        | 우리가 그려서 그대로                  | 해당 없음(직접)                 | 작음(2026-05 릴리스)    | 27KB + dnd-kit                 | 테마 최고. 화면 작업 많음  |
| 직접 그리기(Astryx만)  | –                                  | 무료                    | 직접 구현              | 직접                        | 직접                  | 그대로                                | 직접                            | –                       | 0                              | 범위가 작아 해 볼 만함     |
| MIT daygrid 한 줄      | MIT                                | 무료                    | 됨(실측)               | 없음, 막대가 포개짐         | 오늘 칸               | 기존 그대로                           | ko                              | –                       | 0                              | 부족(4.1절)                |

---

## 6. 그릴링에서 물을 질문

1. **타임라인에서 무엇을 끌 수 있어야 하나?** 보기만 할지, 옮기기(시작일·마감 함께)까지 할지, 양끝 늘이기까지 할지. 시작일이 없는 업무를 끌면 시작일이 생기는지, 마감만 바뀌는지. 보기 전용이면 Recharts 같은 차트나 직접 그리기로 충분하다.
2. **업무를 어떻게 줄 세우나?** 리스트별 머리줄 아래에 업무를 한 줄씩 놓을지(미분류는 어디에 둘지), 리스트 없이 마감 순으로 한 줄씩 놓을지, 포개도 되는지. "업무 하나가 한 줄"이 필요하면 MIT daygrid 흉내는 빠진다.
3. **기간과 오늘을 어떻게 보이나?** 보통 보는 범위(몇 주인지 몇 달인지), 오늘 선이 꼭 필요한지, 주말·공휴일 칸을 칠할지. 오늘 선이 꼭 필요하면 SVAR·DHTMLX 무료판은 빠진다.
4. **막대 말고 무엇이 보이나?** 업무의 할 일(예정일)을 막대 위 점으로 보일지, 완료한 업무를 보일지 숨길지, 막대에 남은 기간·진행률을 쓸지.
5. **FullCalendar Premium에 돈이나 라이선스를 쓸 생각이 있나?** 상용 $480~(회사 돈인지 개인 돈인지, 로컬 Electron 앱이 약관에 드는지 문의 필요). 또는 Tasker를 AGPLv3로 내놓을 생각이 있는지. 둘 다 아니면 무료 대안이나 직접 그리기로 간다.

---

## 확인 못 한 것

- **FullCalendar Premium의 개발자 수별 가격.** 구매 화면은 가격을 서버 API에서 불러온다. 그 API 호출이 이 환경에서 막혀 읽지 못했다. 확인한 것은 "Starting at $480"과 "1–10 developers"뿐이다 [F2].
- **상용 약관이 로컬 Electron 앱을 덮는지.** 약관 4조 a)는 "hosted as Web Applications"이고, 데스크톱 앱이나 설치형 앱을 따로 말하지 않는다 [F4]. 판매자에게 물어야 한다.
- **AGPL 키를 비공개 레포에서 쓰는 것의 적법성.** 원문 해석과 판매자 설명이 다르다(2.3절). 법률 판단이 아니다.
- **Premium 뷰를 실제로 띄운 모습.** 설치하지 않았으므로 경고 띠, classic 테마 변수 적용, 한국어 머리말을 눈으로 보지 않았다. 모두 소스와 문서에서 읽었다.
- **무료 대안의 실제 동작.** 다섯 후보 모두 문서와 배포 파일만 읽었고 띄워 보지 않았다. 번들 크기는 배포 파일 크기이고, 압축(gzip)이나 트리 셰이킹 뒤 크기는 재지 않았다.
- **각 후보의 키보드 끌기와 접근성.** 문서에서 찾지 못했다.
- **SVAR의 늘이기 손잡이 모양과 한국어 번역 방법.** `drag-task`의 `width`로 늘이기는 확인했다 [S4]. 지역화 안내 페이지는 찾지 못했다(주소가 404).
- **AGPL 원문.** gnu.org가 403·429를 돌려줘서 SPDX 사본으로 읽었다 [L1].
- **MIT daygrid를 넓은 상자에 넣고 바깥에서 가로 스크롤하는 방법**, 업무마다 캘린더를 하나씩 쌓는 방법. 테스트하지 않았다.
- 상용 제품(Bryntum, Highcharts Gantt, Mobiscroll 등)은 보지 않았다.

---

## 참고 자료

FullCalendar (2026-12-11 조회, 사이트 표기 버전 v7.1.5):

| 기호  | 자료                                      | 본 곳                                                                                                                                          |
| ----- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [F1]  | 라이선스 페이지                           | Standard, Commercial Use, Non-Commercial Use, AGPLv3 절                                                                                        |
| [F2]  | 가격 페이지                               | Premium 카드, FAQ                                                                                                                              |
| [F3]  | 구매 화면                                 | 상품 설명과 "that you host" 툴팁(페이지 JS 청크에서 읽음)                                                                                      |
| [F4]  | 상용 라이선스 약관                        | 1, 2, 3, 4, 6조. 본문은 페이지가 부르는 `/api/commercial-license/terms`에서 읽음                                                               |
| [F5]  | `schedulerLicenseKey` 문서                | Outdated, Invalid, The Old GPL Key                                                                                                             |
| [F6]  | Premium 플러그인 문서                     | Free Trial                                                                                                                                     |
| [F7]  | 플러그인 목록                             | Premium 표시                                                                                                                                   |
| [F8]  | Timeline View 문서                        | 개요, 옵션, See Also                                                                                                                           |
| [F9]  | npm `@fullcalendar/react-scheduler@7.1.5` | `npm view` 메타데이터, tarball의 `package.json`, `LICENSE.md`, `README.md`, `chunks/b7851296.js`, `chunks/dafe904f.d.ts`, `chunks/9b17bf20.js` |
| [F10] | 설치된 `@fullcalendar/react@7.1.5`        | `node_modules/@fullcalendar/react/chunks/2e5357d6.js`, `cb566841.js`, `fa1f8f07.d.ts`                                                          |

라이선스 원문:

| 기호 | 자료                                               |
| ---- | -------------------------------------------------- |
| [L1] | GNU AGPLv3 원문(SPDX 사본). 0조, 2조, 13조         |
| [L2] | CC BY-NC-ND 4.0 Legal Code. 1조 i항(NonCommercial) |

대안 라이브러리 (npm은 `npm view`, 패키지 파일은 jsDelivr로 읽음):

| 기호 | 자료                                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [P1] | npm `frappe-gantt@1.2.2`: `license.txt`, `README.md`, `dist/frappe-gantt.es.js`, `dist/frappe-gantt.css`                                                                   |
| [S1] | npm `@svar-ui/react-gantt@2.8.5`: `license.txt`, `readme.md`, `types/index.d.ts`, `dist/index.css`, `dist/index.es.js`                                                     |
| [S2] | SVAR 문서 Themes and styling                                                                                                                                               |
| [S3] | SVAR 문서 `markers`                                                                                                                                                        |
| [S4] | SVAR 문서 `drag-task`                                                                                                                                                      |
| [S5] | npm `@svar-ui/core-locales@2.6.3`, `@svar-ui/gantt-locales@2.8.4` 파일 목록                                                                                                |
| [V1] | npm `vis-timeline@8.6.0`: `LICENSE.md`, `package.json`, `README.md`, `styles/vis-timeline-graph2d.css`, `peer/esm/vis-timeline-graph2d.min.js`                             |
| [V2] | vis-timeline 문서 Timeline: Configuration Options, Editing Items, Localization, Styles                                                                                     |
| [V3] | Moment.js 문서 머리말(프로젝트 상태)                                                                                                                                       |
| [D1] | npm `dhtmlx-gantt@10.1.1`: `LICENSE.md`, `README.md`, `whatsnew.md`, `codebase/` 파일. `npm view dhtmlx-gantt@9.1.4 license`                                               |
| [N1] | npm `dnd-timeline@3.1.1`: `package.json`, `README.md`, `dist/index.d.ts`, `dist/index.mjs`                                                                                 |
| [N2] | npm `@dnd-kit/core@6.3.1` 메타데이터                                                                                                                                       |
| [R1] | npm `react-calendar-timeline`: dist-tags, peerDependencies, `README.md`, `dist/style.css`                                                                                  |
| [R2] | npm `gantt-task-react`, `@wamra/gantt-task-react`, `planby` 메타데이터                                                                                                     |
| [R3] | npm `recharts@3.11.3` 메타데이터                                                                                                                                           |
| [G]  | GitHub REST API `repos/{owner}/{repo}`(별, 열린 이슈·PR, archived, pushed_at)                                                                                              |
| [A1] | Astryx CLI 0.7.21: `npx astryx search timeline`, `discover timeline`, `discover gantt`, `template dashboard-progress`(출력만 읽음), `component Grid`, `component GridSpan` |

[F1]: https://fullcalendar.io/license
[F2]: https://fullcalendar.io/pricing
[F3]: https://fullcalendar.io/purchase
[F4]: https://fullcalendar.io/commercial-license
[F5]: https://fullcalendar.io/docs/schedulerLicenseKey
[F6]: https://fullcalendar.io/docs/premium
[F7]: https://fullcalendar.io/docs/plugin-index
[F8]: https://fullcalendar.io/docs/timeline-view
[F9]: https://www.npmjs.com/package/@fullcalendar/react-scheduler
[L1]: https://raw.githubusercontent.com/spdx/license-list-data/main/text/AGPL-3.0-only.txt
[L2]: https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.en
[P1]: https://www.npmjs.com/package/frappe-gantt
[S1]: https://www.npmjs.com/package/@svar-ui/react-gantt
[S2]: https://docs.svar.dev/react/gantt/guides/styling/
[S3]: https://docs.svar.dev/react/gantt/api/properties/markers/
[S4]: https://docs.svar.dev/react/gantt/api/actions/drag-task/
[S5]: https://www.jsdelivr.com/package/npm/@svar-ui/core-locales
[V1]: https://www.npmjs.com/package/vis-timeline
[V2]: https://visjs.github.io/vis-timeline/docs/timeline/
[V3]: https://momentjs.com/docs/
[D1]: https://www.npmjs.com/package/dhtmlx-gantt
[N1]: https://github.com/samuelarbibe/dnd-timeline
[N2]: https://www.npmjs.com/package/@dnd-kit/core
[R1]: https://www.npmjs.com/package/react-calendar-timeline
[R2]: https://www.npmjs.com/package/gantt-task-react
[R3]: https://www.npmjs.com/package/recharts
[G]: https://docs.github.com/en/rest/repos/repos#get-a-repository

레포 안:

- `docs/spec-v1.md` 5장, 7.1, 7.3
- `docs/research/fullcalendar-week-day-drag.md` 3장
- `src/renderer/src/views/calendar.css`(FullCalendar 변수 → Astryx 토큰)
- `src/shared/domain/types.ts`(`Project`), `src/shared/domain/history.ts`(실행 취소)
- `AGENTS.md`(Astryx 규칙)
