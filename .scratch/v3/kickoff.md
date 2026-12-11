# v3 시작 준비

2026-12-11. v2를 닫은 뒤(티켓 12개 모두 done), 다음 세션에서 v3를 바로 시작할 수 있게 정리한 문서다. 결정은 아직 하나도 하지 않았다. 아래 "후보"와 "물을 것"은 그릴링의 출발점일 뿐이다.

## 진행 방식 (v2와 같음)

1. **그릴링**(grilling + domain-modeling): 후보마다 넣을지와 동작을 묻는다. 새 용어는 `GLOSSARY.md`, 되돌리기 어려운 결정은 `docs/adr/`에 남긴다. 사실 조사가 더 필요하면 research 스킬로 배경 에이전트에 맡기고 `docs/research/`에 둔다.
2. **`/to-spec`** → `docs/spec-v3.md`, **`/to-tickets`** → `.scratch/v3/issues/NN-*.md`. 이 두 명령과 `/implement`는 사용자만 입력할 수 있다.
3. **구현:** 티켓마다 tdd → code-review → 커밋. v2 후반처럼 한 세션에서 티켓마다 새 하위 에이전트(Opus, 티켓의 권장 effort)로 차례로 할지, `/clear` 후 `/implement`로 하나씩 할지는 시작 때 사용자에게 묻는다. 같은 파일을 고치는 티켓은 병렬로 돌리지 않는다.
4. **마무리:** v3 전체에 내장 `code-review`·`security-review`·`simplify`, 기능 테스트 페이지(v2의 "Tasker v2 기능 테스트"처럼), 사람 확인 목록. UI가 크게 바뀌면 frontend-design 기준 점검(`.scratch/v2/ui-review.md` 방식)도.

## 후보 (`docs/spec-v1.md` 5장 v3 줄)

| 후보 | 지금 상태 | 그릴링에서 물을 것 | 조사 |
|---|---|---|---|
| 업무 타임라인 | 없음. 업무를 시간축에 가로 막대로 나란히 보는 화면(간트 차트처럼). spec-v1 7.3: FullCalendar에서는 유료 범위라 v3 때 다시 판단 | 넣을지, 끌기로 기간을 바꿀지, 리스트별 묶음, 할 일도 보일지, 캘린더 뷰의 한 종류인지 따로인지 | `docs/research/project-timeline.md`(준비 중) |
| 시간 블록 | 할 일은 시각 하나만 있고 주·일 뷰에 30분 고정 길이로 그린다. 길이 조절 불가(v2 범위 밖) | 할 일에 길이(끝 시각)를 둘지, 캘린더에서 끝을 늘여 바꿀지, 겹칠 때 경고, 데이터 형식 버전 3 | 기존 `docs/research/fullcalendar-week-day-drag.md`(timegrid 끝 늘이기) |
| 메뉴 막대 | 없음. 창을 닫으면 앱이 종료된다(v1). 보안 경계상 새 창을 만들지 않는다 | 메뉴 막대에서 무엇을(오늘 할 일 보기·체크·빠른 추가), 창을 닫으면 메뉴 막대에 남을지, 팝오버 창이 보안 경계와 맞는지 | `docs/research/macos-menubar-login-item.md`(준비 중) |
| 로그인할 때 자동 실행 | 없음(v2 범위 밖, "메뉴 막대와 함께") | 앱 설정에 둘지, ad-hoc 서명에서 되는지(안 되면 시스템 설정에서 직접 넣는 안내) | 위와 같은 파일 |
| 저장된 필터 | 없음. 범위(오늘·다음 7일·마감 임박·리스트·업무·태그 등)는 고정 | 어떤 조건을 조합할지(리스트·태그·우선순위·기간·완료 여부), 사이드바 어디에, 이름·순서 바꾸기, 캘린더에도 적용할지 | 설계 문제라 조사 없음 |
| 자연어 날짜 입력 | 빠른 추가는 제목만 받는다 | 어디서 받을지(빠른 추가만/상세 패널도), 입력 중 인식 결과를 보여 줄지, 반복("매주 월요일")·업무 마감까지 받을지, 잘못 알아들었을 때 고치는 법 | `docs/research/korean-natural-date-input.md`(준비 중) |
| 내보내기 | 없음. 데이터는 `~/Library/Application Support/Tasker/data.json` 하나 | 무엇을 위해(백업·다른 캘린더·보고서), 형식(JSON·CSV·ICS), 가져오기도 할지, 파일 저장 창과 보안 경계 | 설계 문제. 형식을 정하면 필요한 만큼 조사 |

## v2에서 넘어온 것 (함께 넣을지 정할 후보)

- **알림(정시·사전):** v2에서 뺐다. ad-hoc 서명 앱은 macOS가 알림 권한을 거절했고 자체 서명은 키체인 허용 창에 막혔다(`docs/research/macos-notifications.md`). 다시 하려면 키체인 "항상 허용"(보안 부담)이나 유료 Apple Developer ID부터 정해야 한다. 메뉴 막대 조사 결과와 함께 본다.
- **v2 명세 "범위 밖":** 캘린더에서 태그로 걸러 보기(이후 검토), 완료한 날 기준 반복·"매월 둘째 화요일"·횟수로 끝내기, 반복의 "이번만/앞으로 전부", 리스트를 휴지통에 넣기, 앱을 다시 켠 뒤의 실행 취소, 보이는 기간 밖으로 끌어 넘기기, 업무 막대 앞쪽 끝 조절, 공휴일을 인터넷에서 받기.
- **써 보고 정하기로 한 것**(`.scratch/v2/human-review.md` 결정 4·10): 시각 입력칸 하나를 고쳐도 실행 취소 단계가 여러 개 생김, 다음 반복 할 일이 메모를 그대로 이어받아 체크한 마크다운 상자도 체크된 채로 옮겨 감.
- **UI에 남은 것**(`.scratch/v2/ui-review.md` D, `docs/walkthrough-v2.html` "볼 만한 것"): 960px 월 뷰에서 상세 패널을 열면 칸 안 할 일 제목이 두 글자, 기본 폭 사이드바의 긴 업무 이름 말줄임, 가운데 칸 600px 미만에서 줄 끝 라벨이 짧아짐, 사이드바 태그 개수의 세로줄 어긋남.
- **안 만듦**(spec-v1 5장): 하위 할 일, 업무 반복, 칸반, 위치·이동시간 알림, 외부 서비스 연동(두레이·캘린더). ADR 0003.

## 알아 둘 기술 사실

- **데이터 형식이 바뀌면 버전 3과 옮기기가 맨 앞 티켓이다.** v2의 티켓 01처럼 저장 모듈이 버전 2 파일을 읽어 버전 3으로 옮기고 옮기기 전 사본(`data.v2.json` 등)을 남긴다(`src/main/persistence/index.ts`, 테스트 방식은 `persistence.test.ts`). 시간 블록(끝 시각)·저장된 필터가 형식을 바꿀 가능성이 크다.
- **모듈 경계:** 규칙은 도메인(`src/shared/domain`, 순수 함수, `apply` 명령과 질의), 파일은 저장 모듈, 화면은 질의 결과만 그린다. 실행 취소 이력은 `history.ts`(명령 하나 = 한 단계, 최근 50). `docs/design/modules.md`.
- **보안 경계:** 새 창을 만들지 않고, 창은 앱 화면 밖으로 이동하지 않으며, IPC는 앱 화면에서 온 것만 받는다(`src/main/security.ts`, modules.md 3장). 메뉴 막대 팝오버와 내보내기 저장 창이 이 경계를 건드린다.
- **화면:** Astryx 0.7.21. 앱 테마는 `src/themes/tasker/taskerTheme.ts`이고, 고치면 `npx astryx theme build src/themes/tasker/taskerTheme.ts`로 다시 빌드한다(`src/astryx-themes.ts`는 생성 파일). 한국어 문구집 등록, 문구 보충은 `src/renderer/src/app/astryxText.ts`. AGENTS.md 규칙(컴포넌트·토큰, div 금지, 공통 모양은 테마)을 지킨다. 설치 전 `npx astryx doctor --built out/renderer`.
- **캘린더:** FullCalendar 7.1.5의 MIT 범위(daygrid·timegrid·interaction)만 쓴다.
- **테스트와 확인 도구:** 테스트 185개(`npm test`), `npm run typecheck`. 화면은 `scripts/capture/shot.sh`(캡처·클릭 테스트, `KEEP_DATA`·`CHMOD_RO`·`TASKER_THEME`), 설치는 `npm run dist` 후 `/Applications/Tasker.app` 교체.
- **원격 없음:** 로컬 전용 레포라 push·PR이 없다. 내장 `security-review`는 `origin/HEAD`가 필요해 임시로 `git update-ref refs/remotes/origin/HEAD <기준 커밋>`을 만들고 끝나면 `-d`로 지운다.
- **공휴일 패키지:** `@hyunbinseo/holidays-kr` 5.2027.2. 해마다 하반기에 올리고 다시 빌드한다(spec-v2 "사람이 직접 확인할 것").

## 사용자와 일하는 방식 (v2에서 확인한 것)

- 설명은 결론 → 이유 → 질문 순서로 짧게 한다. 표와 용어를 겹겹이 쌓지 않는다.
- 선택지를 낼 때는 추천을 하나 붙인다. 사용자는 "추천대로"로 답하는 경우가 많다.
- "통상적으로 권장되는 방식으로"처럼 결정을 맡기면, 1차 자료로 통상 선택을 확인하고 기존 명세 결정과 맞는 쪽을 근거와 함께 고른다.
- 큰 작업은 "전부 한 번에"를 맡기기도 하고 중간에 "일시 중단"을 하기도 한다. 하위 에이전트에게 안전한 지점에서 멈추게 하고(커밋 없이, 바뀐 파일은 그대로), 이어서 하라고 하면 같은 에이전트를 이어서 쓴다.
