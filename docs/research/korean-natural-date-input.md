# 한국어 자연어 날짜 입력 조사 (v3 후보 "자연어 날짜 입력")

- 조사일: 2026-12-11. v3 후보 "빠른 추가에서 한국어로 날짜 받기"를 그릴링하기 전에 사실을 모은 문서다. 정해진 것은 없다.
- 지금 빠른 추가 입력칸은 제목만 받는다([명세 v1](../spec-v1.md) 4.1, [명세 v2](../spec-v2.md) "화면에 보이는 것").
- 근거는 1차 자료만 썼다.
  - 라이브러리: GitHub 소스·테스트·커밋·PR(GitHub API), npm 레지스트리 메타데이터와 배포된 tarball.
  - 다른 앱: 공식 도움말과 공식 블로그.
  - 도움말 페이지는 웹 요약 도구로 읽었다. 그래서 인용문의 철자·문장부호가 원문과 조금 다를 수 있다.
- **실측**: 패키지는 레포 밖 임시 폴더(`/private/tmp/claude-501/s/077121798322/scratchpad/nlp/`)에만 설치해 돌렸다. 임시 폴더라 지워질 수 있다. 레포에는 아무것도 설치하지 않았다.
  - 환경: Node 24.22.1, `TZ=Asia/Seoul`, 기준 시각 **2026-12-11(금) 09:00**. 기준 시각을 바꾼 실측은 따로 적었다.
  - chrono-node의 한국어는 npm에 아직 없다. 그래서 GitHub master(커밋 `59d0b2b`, 2026-11-03)의 소스를 esbuild 0.28.2로 묶어 돌렸다.
  - 번들 크기는 esbuild `--bundle --minify`(브라우저용 ESM)로 만든 파일의 바이트 수와 `gzip -9` 결과다.
- 표시 규칙: 소스나 문서에서 읽어 낸 추론은 "(추론)", 돌려서 본 것은 "(실측)"으로 표시했다. 공식 문서에 없는 내용은 "공식 문서에 없음"이라고 적었다.

## 요약

- **지금 npm에서 받아 예시 8문장을 모두 알아듣는 라이브러리는 ko-chrono 0.6.0 하나다**(실측). 제목 떼기와 "매주 월요일"의 반복 규칙(RRULE)까지 준다. 다만 처음 배포된 지 6주 된 1인 프로젝트이고 버전도 0.x다([KC4][KC5]).
  - 채팅 문장에 맞춰 범위를 넓게 잡았다. 그래서 할 일 제목에서는 "1/4분기"를 1월 4일로, "v2.1 배포"를 2월 1일로 잘못 잡았다(실측).
- **chrono-node의 한국어(`ko`)는 master에만 있고 npm 최신판(2.10.3)에는 없다.** 2026-11-03에 병합됐고([CN3]), 2.10.3은 그보다 먼저인 2026-10-12에 나왔다([CN5]).
  - master 기준으로도 8문장 중 5개만 알아듣는다. "12/24", "3일 뒤"는 못 읽는다. "매주"는 반복으로 읽지 못하고 제목에 남는다. "까지"는 매칭에 들어가지 않는다(실측).
- **그 밖의 JS 라이브러리는 한국어 문장에서 날짜를 찾지 못한다.** sugar-date는 문장 전체가 날짜일 때만 읽고, 마지막 배포는 2018년이다. any-date-parser는 날짜 형식만 읽는다. @chatwoot/natural-date는 영어 문법에 단어만 바꿔 끼우는 방식이다(실측).
- **작은 문법을 직접 만들어 보니 75줄(JS)로 8문장을 모두 읽었다**(실측). 크기는 압축 3.0KB, gzip 1.4KB이고, date-fns는 앱에 이미 있으니 따로 세지 않았다. 단어 경계를 엄하게 잡아서 위의 오탐(1/4분기, v2.1, 오늘의집)도 피했다.
- **오인식을 고치는 방법은 두 갈래다.**
  - Todoist·TickTick은 제목 안에서 날짜를 강조해 보여 주고, 강조된 말을 누르면 보통 글자로 돌아간다. 기능 자체를 끌 수도 있다([TD1][TT1][TT3]).
  - Things 3은 제목이 아니라 날짜 칸(When·Deadline)에서만 자연어를 받는다([TH1]). 한국어는 지원 언어 목록에 없다.
- **추천은 직접 만들기다**(근거는 6장). 다만 그릴링에서 받을 표현을 넓히기로 하면(글피, 이번 달 말, 격주, 한글 숫자 시각 등) ko-chrono를 버전을 고정해서 쓰는 쪽이 낫다.

---

## 1. 한국어를 지원하는 JS 라이브러리

### 1.1 chrono-node

- **라이선스**: MIT([CN1] `LICENSE.txt`, npm `license`).
- **관리 상태**
  - GitHub 별 5,305개, 열린 이슈 156개, 마지막 push 2026-11-03([CN6]).
  - 2026년에만 7번 배포했다: 2.9.1(05-06), 2.9.2·2.10.0(07-12), 2.10.1(07-20), 2.10.2(10-03), 2.10.3(10-12)([CN5]).
- **한국어가 들어온 경위**
  - `src/locales/ko`의 커밋은 둘이다: "Add Korean (ko) locale"(2026-10-31), "Accept a bare weekday character only before a time, particle, or end"(2026-10-31)([CN7]).
  - 둘은 PR #685로 2026-11-03에 병합됐다([CN3]). PR 본문은 이것이 "the first, small PR for Korean support"이고, 파서를 "[ko-chrono], a standalone Korean date parser I maintain"에서 가져왔다고 쓴다. 상대 표현("3일 뒤"), 달("다음달"), 공휴일은 "can follow in separate PRs"라고 했다.
  - README는 `ko`를 "partial support"로 분류한다([CN4] 215행).
- **npm에는 아직 없다**
  - `npm view chrono-node dist-tags`는 `latest: 2.10.3`이다([CN5]).
  - 2.10.3 tarball의 `dist/esm/locales/`에는 ar, de, en, es, fi, fr, id, it, ja, nl, pt, ru, sv, uk, vi, zh만 있다. 설치본에서 `chrono.ko`는 `undefined`다(실측).
  - 다음 배포가 언제인지는 공지가 없다.
- **npm 2.10.3에 한국어를 직접 붙이기 어렵다**
  - `exports` 맵은 `"."`와 `"./*"`(= `dist/*/locales/*/index.js`)만 연다([CN5]).
  - ko 로캘이 쓰는 `includeCommonConfiguration`, `casualReferences`, `AbstractMergeDateTimeRefiner` 같은 내부 모듈은 바깥에서 가져올 수 없다. 그래서 master의 ko 폴더만 복사해서는 안 된다(추론).
- **한국어 범위**: master의 ko 소스는 8개 파일, 314줄이다([CN1]).

| 파서                     | 읽는 것                                                                                               | 근거                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------ |
| `KOCasualDateParser`     | 오늘, 내일, 모레, 내일모레, 글피, 어제, 그저께·그제                                                   | 10행 정규식              |
| `KOWeekdayParser`        | `[일월화수목금토](요일\|욜)`, 앞에 `(지난\|저번\|이번\|다다음\|다음\|담)\s*주`. 주는 월요일에 시작    | 24-31행                  |
| `KOStandardParser`       | `(YYYY년)? M월 D일`                                                                                   | 7행                      |
| `KOTimeExpressionParser` | `(오전\|오후\|새벽\|아침\|낮\|저녁\|밤)? H시 (반\|M분)?`. 한글 숫자 시(세 시, 열두 시). `시간`은 제외 | 13-22행                  |
| 공통                     | ISO 형식(`2026-12-24`)                                                                                | `configurations.ts` 12행 |
| 정제기                   | 날짜+시각 합치기(사이에 `에·의·은·는`), 범위(`부터`, `~`)                                             | refiners 2개             |

- **테스트**: `test/ko/*.test.ts` 4개 파일에 44건이 있고, 기준은 2012-08-10(금)이다([CN2]).
  - 오탐이 아니어야 하는 예도 테스트한다: "내가 낼게", "오일 교환", "2시간 걸려요", "일정 공유", "월급", "다음주 일정 공유", "이번주 목표", "다음주 일 많아", "다음주 화 났어".
  - 테스트하지 않는 것: 오전·오후 없는 시각을 어떻게 볼지("3시 반"은 3시로 둔다), M/D 슬래시 형식, 상대 일수, 반복.
- **번들 크기**(실측): ko만 쓰면 49,546B(gzip 14,516B). 영어만 쓰는 npm 2.10.3은 47,459B(gzip 13,541B)였다.

### 1.2 ko-chrono

- chrono-node와는 **다른 패키지**다. 이름이 비슷하지만 chrono-node에 의존하지 않는다. 런타임 의존성이 없다([KC4] `dependencies` 없음).
- **라이선스**: MIT([KC4], GitHub `license.spdx_id: MIT`).
- **관리 상태**
  - GitHub 저장소는 2026-10-30에 만들어졌다. 기여자 1명(커밋 94개), 별 8개, 이슈는 지금까지 1건(닫힘)이다([KC5]).
  - npm 첫 배포는 2026-10-31이고, 0.6.0(2026-12-09)까지 10번 배포했다. 관리자는 1명이다([KC4]).
  - CI는 시간대 3곳(Asia/Seoul, UTC, America/Los_Angeles)에서 타입 검사, 테스트, ESM·CJS 불러오기를 돌린다([KC6]).
  - 테스트 파일에는 `it(`/`test(` 호출이 857개 있다(소스를 grep으로 센 수이고, 실행하지는 않았다).
- **번들 크기**(실측): `parseEvent`만 가져오면 49,281B(gzip 16,160B)다. npm 압축 해제 크기는 617,188B다([KC4]).
- **한국어 범위**: README의 "읽을 수 있는 표현" 표가 가장 넓다([KC1] 145-159행). 규칙 하나하나와 예상 결과는 SPEC.md 표에 있다([KC2] "구현됨").
  - 상대 일(글피·그글피 포함), "N일 뒤/후", 주·요일, 날짜(`11/5`, `26.11.5`, `11/3(화)`), 월·연, 시각
  - 마감·구간("금요일까지", "3일 안에"), 영업일, 명절·음력, 업무용 한자어(금일, 익일, 차주)
  - **반복**: 매일, 매주 월수금, 격주, 평일마다, N개월마다, 매달 15일, 매달 마지막 주 금요일, 매년 3월 1일. 시작·끝("다음달까지", "총 8회")도 읽는다.
- **애매한 표현은 이렇게 읽는다**([KC1] 165-171행). 이 규칙은 우리가 정할 질문과 같다(그릴링 5).
  - 주는 월요일에 시작한다.
  - 요일만 말하면 오늘을 포함해 가장 가까운 그 요일이다.
  - 오전/오후 없는 1~6시는 오후로 본다.
  - 시각만 있으면 오늘이고, 이미 지났으면 내일이다.
  - 연도 없는 날짜가 이미 지났으면 내년이다.
  - "까지"가 붙으면 `date`는 지금, `end`는 마감이다.
- `ambiguity` 필드로 다른 해석을 함께 준다(`meridiem`, `next-weekday` 등)([KC3] `types.ts` 133-136행).

### 1.3 그 밖에 찾아본 것

npm에서 "korean date parser", "korean natural language date", "한국어 날짜", "natural language date"로 찾았다. 한국어 상대 날짜를 읽는 것은 위 둘과 sugar-date뿐이었다.

| 패키지                       | 라이선스 · 최근 배포 | 한국어                                                                                                               | 실측                                                                                                                                                                                                                            |
| ---------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sugar-date 2.0.6             | MIT · 2018-12-05     | `locales/ko.js` 있음. 오늘·내일·모레, `{num}{unit} 전/후`, `{shift} 주 {weekday}`, `{오전/오후} {h}시 {mm}분`([SG1]) | **문장 전체가 날짜일 때만** 읽는다. "내일 회의록 정리"는 `Invalid Date`. 날짜 부분만 넣으면 내일·모레 오후 3시·다음 주 월요일은 맞고, "3일 뒤"(=후만 앎)·"오후 2시 반"은 실패, "12/24"는 2001-12-24. 번들 90,248B(gzip 32,294B) |
| any-date-parser 2.2.4        | ISC · 2026-08-25     | `Intl` 로캘로 형식만 읽는다. 상대 표현은 영어 now/today/yesterday/tomorrow만([OT1])                                  | ko-KR로 "2026년 12월 24일"은 맞고, "12/24"는 2026-02-12, "내일"은 실패                                                                                                                                                          |
| @chatwoot/natural-date 0.1.0 | MIT · 2026-11-30     | "one English grammar". 다른 언어는 번역 단어를 영어로 바꿔 끼운다([OT2])                                             | 한국어 번역을 줘도 `parseDateFromText`는 전부 null이다. 제안 목록은 "일 after 내일"처럼 영어 어순이 섞여 나온다. 문장 전체가 날짜여야 한다("tomorrow 5pm meeting"은 null)                                                       |
| @calchemy/date-core 0.3.0    | MIT · 2026-09-04     | README 예시가 영어뿐이고, 한국어 언급이 없다([OT3])                                                                  | 돌려 보지 않음                                                                                                                                                                                                                  |

### 1.4 후보 비교

|                                  | chrono-node                           | ko-chrono                                   | sugar-date                      |
| -------------------------------- | ------------------------------------- | ------------------------------------------- | ------------------------------- |
| 라이선스                         | MIT                                   | MIT                                         | MIT                             |
| 한국어가 npm에 있나              | **없음**(master에만, 2026-11-03 병합) | 있음(0.6.0)                                 | 있음(2.0.6)                     |
| 관리                             | 활발, 별 5.3천, 2026년 7회 배포       | 6주 된 1인 프로젝트, 0.x, 10회 배포         | 2018년 이후 배포 없음           |
| 번들(min / gzip)                 | 49.5KB / 14.5KB(ko만, master)         | 49.3KB / 16.2KB(`parseEvent`)               | 90.2KB / 32.3KB                 |
| 문장 속 날짜 찾기                | 됨(`index`, `text`)                   | 됨(`index`, `text`, 제목 떼기 `parseEvent`) | 안 됨(문장 전체만)              |
| 반복                             | 없음                                  | 있음(RRULE과 필드)                          | 없음                            |
| 8문장 중 맞게 읽은 수(실측, 2장) | 5                                     | 8                                           | 0(문장째), 날짜만 떼어 넣으면 3 |

Electron 앱은 내려받기 크기 부담이 웹보다 작다. 그래서 50KB 차이는 고를 때 결정적인 요인이 아니다(추론).

---

## 2. 예시 8문장 실측

기준은 2026-12-11(금) 09:00이다. chrono는 `chrono.ko.parse(text, ref, { forwardDate: true })`, ko-chrono는 `parseEvent(text, { referenceDate })`, "직접"은 4장의 시제품으로 돌렸다. ✓는 기대와 같다는 뜻이고, 기대값은 이 문서가 정한 해석이다.

| 문장                  | 기대                                       | chrono master                                            | ko-chrono 0.6.0                                 | 직접(시제품)                                    |
| --------------------- | ------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| 내일 회의록 정리      | 12-12, "회의록 정리"                       | ✓ "내일"@0                                               | ✓ 제목 "회의록 정리"                            | ✓                                               |
| 모레 오후 3시 리뷰    | 12-13 15:00, "리뷰"                        | ✓ "모레 오후 3시"                                        | ✓                                               | ✓                                               |
| 다음 주 월요일 배포   | 12-14, "배포"                              | ✓                                                        | ✓                                               | ✓                                               |
| 12/24 송년회          | 12-24, "송년회"                            | ✗ 없음                                                   | ✓                                               | ✓                                               |
| 3일 뒤 확인           | 12-14, "확인"                              | ✗ 없음                                                   | ✓                                               | ✓                                               |
| 금요일까지 보고서     | 12-11(오늘) 또는 12-18, "보고서" (정할 것) | △ "금요일"→12-11. "까지"는 매칭 밖. 16:00 기준이면 12-18 | ✓ `date`=지금, `end`=12-11 23:59, 제목 "보고서" | ✓ 12-11                                         |
| 매주 월요일 주간 보고 | 매주 월, 첫 12-14, "주간 보고"             | △ "월요일"@3만. 반복 없음. "매주"가 제목에 남음          | ✓ `FREQ=WEEKLY;BYDAY=MO`, 12-14                 | ✓ `{kind:'weekly', weekdays:[1]}`, 12-14        |
| 오후 2시 반 스탠드업  | 14:30, "스탠드업"                          | ✓ 12-11 14:30(날짜는 짐작한 값)                          | ✓ 12-11 14:30                                   | ✓ 시각만. 날짜는 범위 기본값으로 채워야 함(3.3) |

### 2.1 할 일 제목에서 생기는 오탐(실측)

같은 기준 시각에서 돌렸다. "없음"이 바른 답인 줄이 대부분이다.

| 입력                                                                | chrono master                      | ko-chrono                                   | 직접              |
| ------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------- | ----------------- |
| 일정 공유 / 주간 보고서 작성 / 월간 회의 준비 / 3시간짜리 교육 듣기 | 없음                               | 없음                                        | 없음              |
| 1/4분기 실적 정리                                                   | 없음                               | **"1/4"→2027-01-04**, 제목 "분기 실적 정리" | 없음              |
| 2/3 진행 작업 마무리                                                | 없음                               | **2027-02-03**                              | **2027-02-03**    |
| v2.1 배포                                                           | 없음                               | **"2.1"→2027-02-01**, 제목 "v 배포"         | 없음              |
| 오늘의집 미팅                                                       | **"오늘"**                         | **"오늘"**, 제목 "의집 미팅"                | 없음              |
| 1일 1커밋                                                           | 없음                               | **"1일"→2027-01-01**                        | 없음              |
| 다음 주 일정 정리                                                   | 없음                               | "다음 주"→12-14 (날짜로 볼지는 해석 나름)   | 없음              |
| 2시 미팅                                                            | **12-12 02:00**                    | 12-11 14:00 + `ambiguity: meridiem`         | 14:00             |
| 3시 반 스탠드업                                                     | **12-12 03:30**                    | 15:30 + `meridiem`                          | (돌리지 않음)     |
| 내일 오후 3시~5시 워크숍                                            | 시작 05:00 ~ 끝 15:00 (**뒤바뀜**) | 15:00~17:00                                 | 범위는 지원 안 함 |
| 12.24 송년회 / 14:30 스탠드업                                       | 없음 / 없음                        | 12-24 / 14:30                               | 없음 / 14:30      |
| 격주 화요일 1on1                                                    | "화요일"만                         | `INTERVAL=2;BYDAY=TU`                       | 지원 안 함        |

- chrono의 "2시"가 02:00이 되는 것은 소스 그대로다. 오전·오후가 없고 12 이하인 시는 meridiem을 정하지 않는다(`KOTimeExpressionParser.ts` 50-52행). `forwardDate`를 켜면 지난 시각이 다음 날로 넘어간다.
  - README는 이런 경우 PM을 붙이는 사용자 정제기 예를 든다([CN4] "Customize Chrono").
- ko-chrono의 오탐은 슬래시·점 날짜와 "N일" 단독을 넓게 받아서 생긴다([KC2] "절대", "일 단독" 줄). 앞뒤 글자 경계를 보지 않는다(추론).

### 2.2 기준 시각에 따라 달라지는 것(실측)

| 기준            | 입력                 | chrono master                          | ko-chrono         |
| --------------- | -------------------- | -------------------------------------- | ----------------- |
| 12-11(금) 16:00 | 오후 2시 반 스탠드업 | 12-12 14:30                            | 12-12 14:30       |
| 12-11(금) 16:00 | 금요일까지 보고서    | `forwardDate` 켬: **12-18**, 끔: 12-11 | `end` 12-11 23:59 |
| 12-13(일) 10:00 | 이번 주 월요일 배포  | `forwardDate` 켬: 12-14, 끔: 12-07     | 12-07             |
| 12-13(일) 10:00 | 다음 주 월요일 배포  | 12-14(하루 뒤)                         | 12-14             |

- chrono는 날짜만 말해도 시각을 12:00으로 짐작해 넣는다. `forwardDate`는 이 짐작한 시각까지 기준 시각과 비교한다. 그래서 금요일 16:00에 "금요일"이라고 하면 다음 주로 밀린다(실측). 날짜 단위로 쓰려면 `forwardDate`를 끄고 앞으로 밀지 말지를 우리가 정해야 한다(추론).
- 일요일에 "다음 주 월요일"이 하루 뒤가 되는 것은 둘 다 주를 월요일에 시작하기 때문이다([CN1] `KOWeekdayParser.ts` 10-11행, [KC1] 165행). 이게 맞는 해석인지는 정할 것이다.

---

## 3. 제목에서 날짜 떼기와 반복

### 3.1 매칭 위치를 주나

|           | 위치                                                                   | 조사 처리                                                                                     | 제목 떼기                              |
| --------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------- |
| chrono    | `ParsedResult.index`, `.text`([CN1] `types.ts` 72-77행)                | 조사는 매칭에 안 들어간다("금요일에 봐요"→"금요일", "다음주 금에"→"다음주 금")([CN2])         | 없음. 우리가 `text`와 뒤 조사를 지운다 |
| ko-chrono | `ParseResult.index`, `.text`. "까지"는 `text`에 들어간다("금요일까지") | `parseEvent`가 날짜 바로 뒤 조사(에·까지·로·이나·랑·마다…)를 지운다([KC3] `event.ts` 24-25행) | `parseEvent().title`                   |
| 직접      | 규칙이 지운 구간을 그대로 안다                                         | 경계 정규식으로 정한다                                                                        | 우리가 만든다                          |

- Todoist처럼 "강조된 말을 눌러 무시"를 하려면 무시할 구간을 빼고 제목을 다시 만들어야 한다.
  - ko-chrono는 제목을 만드는 `toEvent`를 내보내지 않는다(`index.ts` 21-35행의 export 목록에 없음, 342-344행 `parseEvent = toEvent(text, parseAll(...))`).
  - 그래서 `parseAll` 결과로 조사 떼기를 우리가 다시 짜야 한다. 30줄 정도 분량이다(추론).

### 3.2 반복 표현을 Tasker 반복 규칙으로

Tasker의 반복 규칙은 `daily | weekly(weekdays 1=월…7=일) | monthly | yearly`에 `interval`과 `until`이 붙는 모양이다. 매월·매년의 기준 날짜는 예정일에서 정한다(`src/shared/domain/types.ts` 28-55행). ko-chrono의 `Recurrence`([KC3] `types.ts` 94-117행)와 맞춰 보면 이렇다.

| ko-chrono                                 | Tasker                                   | 비고                                    |
| ----------------------------------------- | ---------------------------------------- | --------------------------------------- |
| `DAILY`, `interval`                       | `{ kind: 'daily', interval }`            | ✓                                       |
| `WEEKLY`, `byWeekday`(0=일…6=토)          | `{ kind: 'weekly', weekdays }`           | 요일 번호 변환(0→7). 격주·평일마다도 됨 |
| `WEEKLY`, 요일 없음("매주")               | `weekdays` 빼면 예정일의 요일            | ✓(`RecurrenceInput` 주석)               |
| `MONTHLY`, `byMonthDay`=D                 | `{ kind: 'monthly' }` + 예정일 = 첫 회차 | ✓                                       |
| `MONTHLY`, `byMonthDay`=-1(말일)          | 맞는 것 없음                             | 첫 예정일이 31일이면 결과가 같다(추론)  |
| `MONTHLY`, N번째 요일("마지막 주 금요일") | 없음                                     | ✗                                       |
| `YEARLY`, `byMonth`+`byMonthDay`          | `{ kind: 'yearly' }` + 예정일            | ✓                                       |
| `HOURLY`·`MINUTELY`                       | 없음                                     | ✗                                       |
| `until`                                   | `until`(날짜)                            | ✓                                       |
| `count`("총 8회")                         | 없음                                     | ✗ Tasker는 끝나는 날만 받음             |

- chrono는 반복을 읽지 못한다. "매주 월요일"에서 "월요일"만 날짜로 잡는다(2장).
- 직접 만들면 Tasker가 담을 수 있는 것만 받으면 된다. 시제품은 매일, 매주 요일(여러 개), 매월 D일만 받는다.

### 3.3 도메인과 맞출 점(레포 소스)

- **시각만 있고 예정일이 없으면 시각은 버려진다**: `time: fields.scheduled ? fields.time : null`(`src/shared/domain/apply.ts` 445행).
  - 기본함 범위(예정일 없음)에서 "오후 2시 반 스탠드업"을 넣으면 시각이 사라진다. 그래서 시각만 말했을 때 날짜를 무엇으로 할지 정해야 한다(그릴링 5).
- **반복은 예정일이 있어야 한다**: `recurrence-needs-date`(apply.ts 237·394행).
- **`task.create`에는 반복 칸이 없다**(apply.ts 53행). 반복은 `task.recur`로 따로 건다(91행).
  - 실행 취소 이력은 명령 하나마다 한 단계를 남긴다(`history.ts` `record`). 그래서 빠른 추가 한 번이 실행 취소 두 단계가 될 수 있다(추론). 두 가지를 정해야 한다.
    - `task.create`에 반복을 더할지
    - 한 단계로 묶는 장치를 둘지
- **업무의 빠른 추가는 마감이 필수다**([명세 v1](../spec-v1.md) 4.1). "금요일까지 기획서"를 리스트 범위에서 넣으면 업무 마감으로 쓸 수 있다. 업무에는 시각이 없다(명세 v1 101행).

---

## 4. 라이브러리 없이 직접 만들기

### 4.1 방법

- 단어의 첫 글자(문장 처음이나 공백 뒤)에서만 규칙을 시도한다. 규칙은 문자열 앞에 붙는 정규식 목록이다.
- 각 규칙은 끝에 **경계**를 요구한다. 경계는 문장 끝, 공백, 구두점, 또는 조사(에·에는·까지·까지는·부터·은·는·엔) 뒤의 끝·공백이다.
  - 이 경계 덕에 "1/4분기"(뒤에 "분"), "v2.1"(앞에 "v"), "오늘의집"(뒤에 "의집")을 잡지 않는다(실측).
- 날짜 계산은 앱에 이미 있는 date-fns로 한다(`package.json` `date-fns ^4.4.0`).
- 결과는 도메인 모양 그대로 낸다: `{ title, scheduled: 'yyyy-MM-dd' | null, time: 'HH:mm' | null, recurrence: RecurrenceInput | null }`.

시제품의 규칙 부분이다(임시 폴더의 `scripts/mini.mjs`에서 줄여 옮겼다).

```js
const WD = "월화수목금토일"; // 1=월 … 7=일 (types.ts 규약)
const B = "(?=$|\\s|[,.!?]|(?:에는|에|까지는|까지|부터|은|는|엔)(?=$|\\s|[,.!?]))"; // 경계
const RULES = [
  [`^매일${B}` /* → daily */],
  [`^매주\\s*([월화수목금토일](?:요일)?(?:\\s*,?\\s*[월화수목금토일](?:요일)?)*)${B}` /* → weekly */],
  [`^매(?:월|달)\\s*(\\d{1,2})일${B}` /* → monthly, 첫 회차 */],
  [`^(오늘|내일모레|내일|모레)${B}` /* → +0/+1/+2 */],
  [`^(\\d{1,3})\\s*일\\s*(?:뒤|후)${B}` /* → +N일 */],
  [`^(?:(이번|다음|다다음)\\s*주\\s*)?([월화수목금토일])요일${B}` /* → 요일(월요일 시작 주) */],
  [`^(\\d{1,2})\\s*(?:/|월\\s*)(\\d{1,2})(?:\\s*일)?${B}` /* → M/D, M월 D일 (지났으면 내년) */],
  [`^(?:(오전|오후)\\s*)?(\\d{1,2})\\s*시(?:\\s*(반)|\\s*(\\d{1,2})\\s*분)?${B}` /* → 시각 */],
  [`^([01]?\\d|2[0-3]):([0-5]\\d)${B}` /* → HH:MM */],
];
```

### 4.2 크기와 결과(실측)

- 75줄(JS)이고, 반복 3종과 제목 떼기까지 들어 있다. TS로 옮기고 타입을 붙이면 조금 늘어난다(추론).
- 번들: date-fns를 빼고 3,002B(gzip 1,391B). date-fns까지 넣으면 22,952B(gzip 6,985B)인데, date-fns는 이미 앱 번들에 있다.
- 8문장: 모두 기대대로 읽었다(2장 표).
- 오탐: "2/3 진행 작업 마무리"만 2월 3일로 잡았다(2.1 표). 숫자/숫자 형식을 받는 한 피할 수 없다(추론). 받을지는 정할 것이다.
- 의도적으로 뺀 것: 글피, 이번 달 말·다음 달 5일, `12.24`, 격주, 한글 숫자 시(세 시), 정오·저녁, 범위(3시~5시), "로"가 붙은 날짜("내일로 미루기").

### 4.3 직접 만들 때 정해야 하는 규칙

시제품은 ko-chrono SPEC과 같은 쪽으로 정했다([KC1] 165-171행). 어느 길로 가든 같은 질문이 남는다.

1. 요일만 말하면 오늘을 포함하는가(금요일에 "금요일" = 오늘)?
2. "다음 주 X요일"은 월요일에 시작하는 달력 주로 보는가?
3. 오전·오후 없는 1~6시는 오후인가?
4. 연도 없는 날짜가 이미 지났으면 내년인가?
5. 시각만 있으면 날짜는 오늘인가, 범위의 기본 날짜인가? 이미 지난 시각이면 내일로 넘기는가?

### 4.4 테스트

순수 함수 하나(문자열, 오늘 → 결과)라서 명세 v2의 테스트 방식(오늘을 고정하고 예시를 적은 기대값)을 그대로 쓸 수 있다([명세 v2](../spec-v2.md) "테스트 결정"). ko-chrono 저장소의 SPEC 표와 JSON 데이터셋(`data/ko-temporal.json`, MIT)은 예시 문장의 출처로 쓸 수 있다([KC1] 224행, [KC2]). 기대값은 우리 규칙에 맞게 다시 적어야 한다(추론).

---

## 5. 다른 할 일 앱은 어떻게 보여 주고, 오인식은 어떻게 고치나

| 앱       | 어디서 받나                        | 입력 중 표시                | 오인식 고치기                                                                                     | 끄기                                   | 한국어                |
| -------- | ---------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------- |
| Todoist  | 제목 칸(Quick Add)                 | 인식한 날짜를 강조한다      | 강조된 말을 누르면 보통 글자가 되어 제목에 남는다. 강조 직후 Delete/Backspace도 됨                | 일반 설정에서 끔. 끄면 날짜 선택기로만 | 공식 문서에 없음      |
| TickTick | 제목 칸                            | 파란색 강조(2020 블로그)    | "recognized time"을 누르거나 Delete. 강조된 말을 누르면 보통 글자로 돌아가 제목에서 지워지지 않음 | Settings → General → Smart Recognition | 공식 문서에 없음      |
| Things 3 | **제목이 아니라** When·Deadline 칸 | 제안 목록에서 고르고 Return | 칸에서 다시 입력                                                                                  | —                                      | 지원 언어 목록에 없음 |

- **Todoist**
  - "Smart date recognition automatically recognizes dates and deadlines as you type them in the task name field."([TD1])
  - "The smart Quick Add will automatically recognize the date, highlight it, and add it when you save the task."([TD2])
  - 오탐 예를 직접 든다. "Create monthly report"의 "monthly"가 "automatically recognized and highlighted as a recurring date"다.
  - 고치는 법은 "Click the highlighted word in the task name"이고, 그러면 "The word or phrase becomes a part of the task name."이다(웹·macOS·Windows). 모바일은 탭한다([TD1]).
  - 끄면 "you'll only be able to add or change a task's date or deadline by using the scheduler."다([TD1]).
  - 인식 언어는 "automatically based on the selected language in Todoist"이고, 지원하지 않는 언어면 영어로 인식한다. Korean은 앱 언어 목록에 있다. 그러나 날짜 인식이 한국어를 지원하는지는 쓰여 있지 않다([TD4]).
  - 같은 칸에서 `#프로젝트`, `%라벨`, `p1` 우선순위도 받는다([TD3]).
- **TickTick**
  - "TickTick supports recognizing dates and times in tasks." 고치는 법은 "simply press the "Delete" key on the keyboard or click on the "recognized time" to cancel recognition."이다([TT1]).
  - "You can also customise whether the date is removed from the task text or not."([TT2])
  - 2020 공식 블로그: "Tap on the blue-highlighted keywords when adding a task and it will go back to plain text. This will avoid it from being smartly recognized as the due date and being removed from the task name."([TT3])
- **Things 3**
  - 자연어는 When(⌘S)·Deadline(⇧⌘D) 칸에서 받는다. 예: "17d" → 17일 뒤, "3rd wed jul 2026". 부분 입력에는 제안 목록을 보여 준다(예: "Pick any Wednesday in July from a list of suggestions").
  - 제목에서 날짜를 읽는지는 공식 문서에 없다. 지원 언어는 영어·독일어·프랑스어·이탈리아어·스페인어·러시아어·중국어·일본어다([TH1]).

정리하면 고치는 방법은 두 가지다.

```
A 제목 안에서 인식 (Todoist, TickTick)
  [내일] 회의록 정리      ← 입력하는 동안 "내일"을 강조
   └ 누르면 → 내일 회의록 정리 (날짜 없음, 제목에 그대로)
B 날짜 칸에서만 인식 (Things)
  제목: 회의록 정리   When: [내일▾]  ← 제목은 건드리지 않음
```

---

## 6. 비교와 추천

|                    | ko-chrono 0.6.0                                            | chrono-node (ko 배포 뒤)          | 직접 만들기                           |
| ------------------ | ---------------------------------------------------------- | --------------------------------- | ------------------------------------- |
| 지금 쓸 수 있나    | 됨                                                         | **npm에 ko 없음**(배포 시점 미정) | 됨                                    |
| 8문장              | 8/8                                                        | 5/8                               | 8/8                                   |
| 반복 → Tasker 규칙 | 변환 필요, 일부 못 담음(3.2)                               | 없음                              | 담을 수 있는 것만 받음                |
| 제목 떼기          | `parseEvent`(조사까지). 무시 구간은 직접                   | 직접                              | 직접                                  |
| 제목 오탐(2.1)     | 1/4분기·v2.1·1일·오늘의집                                  | 오늘의집, "2시"=02:00             | 2/3만                                 |
| 크기(min)          | 49KB                                                       | 50KB                              | 3KB(+date-fns, 이미 있음)             |
| 위험               | 6주 된 1인 0.x, 범위가 넓어 업데이트로 해석이 바뀔 수 있음 | 배포 대기, 한국어는 "partial"     | 표현을 늘릴 때마다 우리가 짜고 테스트 |
| 오프라인           | 됨                                                         | 됨                                | 됨                                    |

**추천: 직접 만들기.** 이유는 세 가지다.

1. 목표 문장은 4장의 작은 문법(75줄)으로 다 된다(실측).
2. 할 일 제목에서는 "찾지 않을 것"이 더 중요하다. ko-chrono는 채팅 문장을 넓게 받도록 만들어져 제목 오탐이 생긴다(2.1). 그런데 그 경계는 우리가 고칠 수 없다.
3. 결과를 도메인 모양(예정일 문자열, `RecurrenceInput`)으로 바로 낼 수 있다. Date 변환, 요일 번호 변환, RRULE 해석이 필요 없다.

조건이 하나 있다. 그릴링에서 받을 표현을 크게 넓히기로 하면(글피, 이번 달 말, 격주, 한글 숫자 시각, 정오·저녁 등) ko-chrono를 버전을 고정해서 쓰는 편이 낫다. 이때도 우리 함수 하나로 감싸서, 오탐을 거르는 경계 검사와 반복 변환을 그 안에 둔다(추론). chrono-node는 한국어가 npm에 나오기 전까지는 후보가 아니다.

---

## 그릴링 질문

1. **어디서 받나?**
   - 빠른 추가만 받는가, 할 일 상세 패널의 제목 고치기에서도 받는가?
   - 아니면 Things처럼 날짜 칸(예정일)에서만 자연어를 받고 제목은 건드리지 않는가?
2. **인식 결과를 입력하는 동안 보여 줄까?**
   - Todoist·TickTick처럼 강조하고 누르면 무시하는 방식(오인식을 저장 전에 고침)인가?
   - 아니면 저장한 뒤 결과만 보여 주고, 틀리면 실행 취소나 상세 패널로 고치는가?
3. **반복까지 받나?**
   - "매일 / 매주 월요일 / 매월 25일 / 매년 3월 1일"까지인가, 격주·"말일"·"총 N회"는 빼는가?
   - 받는다면 `task.create` + `task.recur` 두 단계를 실행 취소 한 번으로 묶어야 하는가(3.3)?
4. **업무 마감도 받나?**
   - 리스트 범위에서 "금요일까지 기획서"를 업무 마감으로 읽는가(업무는 마감 필수, 시각 없음)?
   - 할 일에서 "까지"는 예정일로 읽어도 되는가?
5. **애매한 규칙을 어떻게 정하나?**(4.3)
   - 금요일에 "금요일"은 오늘인가?
   - 일요일에 "다음 주 월요일"은 내일인가?
   - 오전·오후 없는 "2시"는 14시인가?
   - 범위의 기본 날짜와 문장 속 날짜가 다르면 무엇이 이기는가? 예: 오늘 범위에서 "모레 리뷰"
   - 기본함에서 시각만 말하면 어떻게 하는가?

## 확인하지 못한 것

- chrono-node가 ko를 담아 npm에 언제 배포할지. 공지나 마일스톤을 찾지 못했다.
- ko-chrono의 자체 테스트를 실행하지 않았다(정적으로 센 수만). 이 앱의 빌드(electron-vite, Vite 8)로 묶어 보지 않았고, 묶기는 esbuild로만 했다.
- chrono master는 npm 패키지가 아니라 소스를 esbuild로 묶은 것으로 돌렸다. 배포판과 결과가 다를 수 있다.
- Todoist가 한국어 날짜를 인식하는지. 문서는 앱 언어를 따른다고만 쓴다([TD4]).
- TickTick 지원 언어와 지금 강조 색(파란색은 2020 블로그 기준). Things 3 Quick Entry에서 제목 속 날짜를 읽는지.
- Apple 미리 알림, Microsoft To Do, Google Tasks는 조사하지 않았다.
- `task.create`와 `task.recur`를 이어 부를 때 실행 취소가 실제로 두 단계가 되는지는 돌려 보지 않았다(`record` 소스만 읽음).
- sugar-date가 "12/24"를 2001-12-24로 읽는 원인은 보지 않았다.

## 참고 자료

| 기호  | 자료                                                                   | 본 곳                                                                                       |
| ----- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [CN1] | chrono GitHub 소스, master `59d0b2b`(2026-11-03)                       | `src/locales/ko/**`, `src/types.ts`, `src/configurations.ts`, `src/index.ts`, `LICENSE.txt` |
| [CN2] | chrono 테스트                                                          | `test/ko/ko_casual·ko_standard·ko_time_exp·ko_weekday.test.ts`                              |
| [CN3] | chrono PR #685 "Add Korean (ko) locale"                                | 본문, 병합일                                                                                |
| [CN4] | chrono README(master)                                                  | 215행 로캘 목록, "Customize Chrono"                                                         |
| [CN5] | npm 레지스트리 `chrono-node`                                           | `time`, `dist-tags`, `exports`, 2.10.3 tarball 목록                                         |
| [CN6] | GitHub API `repos/wanasit/chrono`                                      | 별, 열린 이슈, push 시각                                                                    |
| [CN7] | GitHub API 커밋 목록 `path=src/locales/ko`                             | 2026-10-31 커밋 2개                                                                         |
| [KC1] | ko-chrono README(main `d6b379c`, 2026-12-09)                           | 표현 표, 해석 규칙, API                                                                     |
| [KC2] | ko-chrono SPEC.md                                                      | "구현됨" 표                                                                                 |
| [KC3] | ko-chrono 소스                                                         | `src/types.ts`, `src/event.ts`, `src/index.ts`                                              |
| [KC4] | npm 레지스트리 `ko-chrono`                                             | `time`, `maintainers`, `license`, `dependencies`, `dist.unpackedSize`                       |
| [KC5] | GitHub API `repos/jwn7/ko-chrono`                                      | 생성일, 별, 기여자, 이슈                                                                    |
| [KC6] | ko-chrono `.github/workflows/ci.yml`                                   | 시간대 3곳 매트릭스                                                                         |
| [SG1] | npm `sugar-date` 2.0.6 tarball                                         | `locales/ko.js`, `time`                                                                     |
| [OT1] | npm `any-date-parser` 2.2.4 README                                     | Locale Support                                                                              |
| [OT2] | npm `@chatwoot/natural-date` 0.1.0 README                              | Other languages                                                                             |
| [OT3] | npm `@calchemy/date-core` 0.3.0 README                                 |                                                                                             |
| [TD1] | Todoist Help, "Turn smart date recognition on or off"(2026-12-10 갱신) |                                                                                             |
| [TD2] | Todoist Help, "Schedule a date and time for your Todoist tasks"        |                                                                                             |
| [TD3] | Todoist Help, "Use Task Quick Add in Todoist"                          |                                                                                             |
| [TD4] | Todoist Help, "Change languages in Todoist"                            |                                                                                             |
| [TT1] | TickTick Help, "Add Tasks"                                             |                                                                                             |
| [TT2] | TickTick Help, "Smart Recognition"                                     |                                                                                             |
| [TT3] | TickTick Blog, "20 Lesser-Known TickTick Features"(2020-12-08)         | "Remove date/time in the task name"                                                         |
| [TH1] | Things Support, "Using Natural Language Input"                         |                                                                                             |

[CN1]: https://github.com/wanasit/chrono/tree/59d0b2b3004a26340ef75a27ac73c6c7b9bd8d87/src/locales/ko
[CN2]: https://github.com/wanasit/chrono/tree/59d0b2b3004a26340ef75a27ac73c6c7b9bd8d87/test/ko
[CN3]: https://github.com/wanasit/chrono/pull/685
[CN4]: https://github.com/wanasit/chrono/blob/59d0b2b3004a26340ef75a27ac73c6c7b9bd8d87/README.md
[CN5]: https://registry.npmjs.org/chrono-node
[CN6]: https://api.github.com/repos/wanasit/chrono
[CN7]: https://api.github.com/repos/wanasit/chrono/commits?path=src/locales/ko
[KC1]: https://github.com/jwn7/ko-chrono/blob/d6b379cadd4d03f7b536c0a75e64fa6c11530c04/README.md
[KC2]: https://github.com/jwn7/ko-chrono/blob/d6b379cadd4d03f7b536c0a75e64fa6c11530c04/SPEC.md
[KC3]: https://github.com/jwn7/ko-chrono/tree/d6b379cadd4d03f7b536c0a75e64fa6c11530c04/src
[KC4]: https://registry.npmjs.org/ko-chrono
[KC5]: https://api.github.com/repos/jwn7/ko-chrono
[KC6]: https://github.com/jwn7/ko-chrono/blob/d6b379cadd4d03f7b536c0a75e64fa6c11530c04/.github/workflows/ci.yml
[SG1]: https://registry.npmjs.org/sugar-date
[OT1]: https://www.npmjs.com/package/any-date-parser
[OT2]: https://www.npmjs.com/package/@chatwoot/natural-date
[OT3]: https://www.npmjs.com/package/@calchemy/date-core
[TD1]: https://www.todoist.com/help/articles/turn-smart-date-recognition-on-or-off-63WfIr
[TD2]: https://www.todoist.com/help/articles/introduction-to-dates-and-time-q7VobO
[TD3]: https://www.todoist.com/help/todoist/features/use-task-quick-add-in-todoist-va4Lhpzz
[TD4]: https://www.todoist.com/help/articles/change-languages-in-todoist-EJZMow
[TT1]: https://help.ticktick.com/articles/7055782422935240704
[TT2]: https://help.ticktick.com/articles/7081924556310446080
[TT3]: https://blog.ticktick.com/2020/12/08/20-lesser-known-ticktick-features/
[TH1]: https://culturedcode.com/things/support/articles/9780167/

레포 안:

- `docs/spec-v1.md` 4.1(빠른 추가), 101행(업무는 날짜 단위)
- `docs/spec-v2.md` "화면에 보이는 것", "테스트 결정"
- `src/shared/domain/types.ts` 28-55행(`Recurrence`, `RecurrenceInput`)
- `src/shared/domain/apply.ts` 53·91행(명령), 237·394행(`recurrence-needs-date`), 445행(예정일 없으면 시각 버림)
- `src/shared/domain/history.ts` `record`
