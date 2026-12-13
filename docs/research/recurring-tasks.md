# 반복 할 일 조사 (v2 "할 일 반복" 준비)

- 조사일: 2026-12-09. [명세](../spec-v1.md) 5장의 v2 항목 "할 일 반복"과 [ADR 0003](../adr/0003-no-subtasks-recurrence-on-tasks-only.md)을 위한 사전 조사다. 정해진 것은 없다.
- 근거는 1차 자료만 썼다. 각 회사의 공식 도움말·공식 블로그·릴리스 노트·공식 매뉴얼, 그리고 RFC 원문이다. 예외는 Asana 두 가지다.
  - Asana의 현재 도움말 페이지([S4])는 본문을 자바스크립트로만 그려서 자동으로 읽지 못했다. 대신 같은 주제를 다룬 **공식 Asana Guide의 2022-12-30 보관본**(Wayback Machine, [S1])을 읽었다. 지금 도움말과 문구가 다를 수 있다.
  - **Asana 공식 포럼의 Asana 팀 직원 답변** 두 건([S2], [S3])을 썼다. 쓸 때마다 "직원 답변"이라고 밝혔다.
- 공식 문서가 말하지 않는 것은 "공식 문서에 없음"이라고 적었다. 문서에서 읽어 낸 추론은 "(추론)"으로 표시했다.
- 이 문서에서만 쓰는 말이 있다. **회차**는 반복의 한 번(occurrence)이다. **시리즈**는 한 반복 규칙에서 나오는 회차 전체다.
- 비교하는 세 모양은 다음과 같다. 여기에 규칙을 든 템플릿에서 사본을 찍는 모양(Things 3)이 따로 있다.

```
A  할 일 1개 ── 완료하면 예정일만 다음 회차로 옮김 (완료한 회차는 할 일로 남지 않음)
B  [완료] 회차1  [완료] 회차2  [열림] 회차3    ← 완료하면 다음 회차를 새로 만듦, 열린 건 늘 1개
C  [열림] 회차3  [열림] 회차4  [열림] 회차5    ← 미래 회차 여러 개를 미리 따로 만들어 둠
```

## 요약

- **가장 흔한 모양은 B 계열이다.** 완료한 회차는 완료로 남고 다음 회차 하나가 열린다. Asana·Microsoft Planner·OmniFocus는 문서에 그렇게 쓰고, Apple 미리 알림·Google Tasks는 겉보기 동작이 그렇다. Things 3은 템플릿에서 사본을 찍는 변형이다. 같은 할 일의 날짜만 옮기는 A는 Todoist뿐이고, Todoist도 완료 기록은 Reporting에 따로 남긴다.
- **C(미래 회차를 미리 여러 개 만들기)를 택한 앱은 없다.** 미래 회차는 계산해서 그리기만 한다(Todoist·TickTick·Apple·Google). 현재 회차를 끝내기 전에는 미래 회차를 건드리지 못하게 막는 앱이 많다(TickTick·Apple·이전 Planner).
- **늦은 완료의 기본은 원래 일정 기준이고, 지난 회차는 건너뛴다**(Todoist, Asana, OmniFocus의 "Catch up automatically"). 완료일 기준은 따로 고르는 옵션이다(every!, After Completion, By Completion Date, Periodically, From Completion). 예외로 Things의 정기 반복은 놓친 사본이 Today에 쌓인다.
- **체크 해제는 거의 문서화되지 않았다.** Todoist는 아예 막고 몇 초짜리 실행 취소만 둔다. Apple은 미완료로 되돌릴 수 있다고만 쓴다. 이미 나온 다음 회차를 어떻게 하는지는 조사한 어느 앱도 쓰지 않았다.
- **이유를 직접 쓴 공식 문서는 드물다.** Things는 완료 후 반복이 "반복 사이 간격을 유지"한다고 썼다. Asana 직원은 완료 기준 반복이 할 일이 몰리지 않게 한다고 썼다. Todoist는 완료 회차가 "다시 집어 들 수 있는 할 일이 아니라 기록"이라서 되돌리지 못한다고 썼다. 나머지 이유는 동작에서 읽은 추론이다.
- **표준은 정하지 않았다.** RFC 5545는 반복 VTODO를 회차별로 완료하는 방법을 정하지 않았다. JSCalendar(RFC 8984)는 "현재 회차를 단일 Task로 떼어 내고 나머지를 새 반복으로" 나누는 방법을 제시한다. B와 같은 모양이다.

## 앱별 비교 표

칸이 좁아 줄여 썼다. 자세한 문구와 근거는 아래 질문별 절에 있다. 대괄호는 [참고 자료](#참고-자료)의 기호다.

| 앱                                   | 1 완료 모양 · 완료 회차 위치                                                             | 2 늦은 완료                                                                                          | 3 체크 해제                                                    | 4 편집                                                               | 5 삭제                                                                | 6 미래 회차                                              | 7 컨테이너 · 하위 항목                                                         | 8 끝내기                                 | 9 완료 직후 실행 취소                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------- | --------------------------------------- |
| Todoist                              | **A**. 완료 기록은 Reporting, 보기 옵션으로 표시 [T2][T3]                                | `every`=원래 일정, `every!`=완료일. 늘 미래 날짜로, 지난 회차는 건너뜀 [T1][T2]                      | 불가 [T3]                                                      | 규칙 문구 편집=전체, 날짜 고르기=다음 회차만 [T1]                    | 할 일 전체만, 실행 취소 불가 [T5]. 한 회차: 공식 문서에 없음          | 기본 숨김, 캘린더 레이아웃에서 켬 [T1]                   | 프로젝트에 남지만 프로젝트 완료 목록엔 안 나옴. 하위 작업 초기화 옵션 [T2][T4] | 종료일·기간, Complete forever [T1][T2]   | 몇 초짜리 Undo 팝업, 날짜를 되돌림 [T2] |
| TickTick                             | 공식 문서에 없음. 현재 회차를 끝내야 미래 회차를 고칠 수 있음 [K2]                       | By Due Date / By Completion Date [K1]. 지난 회차: 공식 문서에 없음                                   | 공식 문서에 없음                                               | 캘린더에서 "Only this Recurrence" [K1]                               | 이번 회차 건너뛰기 [K2]. 삭제: 공식 문서에 없음                       | 캘린더 "Show All Repeat Cycles" [K3]                     | 공식 문서에 없음                                                               | 종료일 / 횟수 [K1]                       | 공식 문서에 없음                        |
| Things 3                             | **템플릿+사본** [H1]. 완료 사본 위치: 공식 문서에 없음                                   | 정기=일정대로, 놓치면 Today에 쌓임. 완료 후=간격 유지 [H2]                                           | 공식 문서에 없음                                               | 템플릿 편집=이후 사본. 3.23부터 "예외" 또는 "규칙 변경" [H1][H3]     | Stop·Pause [H1]. 삭제: 공식 문서에 없음                               | Upcoming에 템플릿·사본, 사본에 회색 반복 아이콘 [H1][H3] | 반복 프로젝트=템플릿, 그 안의 할 일은 따로 반복 불가 [H1]                      | 종료일(정기만), Stop [H1][H2]            | 공식 문서에 없음                        |
| Apple 미리 알림                      | 겉보기 **B**. 그날 회차는 완료 구역으로, 다음 회차가 목록에 [A1]                         | 공식 문서에 없음                                                                                     | 미완료로 되돌릴 수 있음. 다음 회차 처리: 공식 문서에 없음 [A1] | 공식 문서에 없음                                                     | 일반 삭제는 최근 삭제된 항목에 30일 [A3]. 회차 구분: 공식 문서에 없음 | 캘린더에서 흐리게, 현재 회차를 끝내야 완료 가능 [A4]     | 공식 문서에 없음                                                               | End Repeat: 날짜 [A2]                    | 공식 문서에 없음                        |
| Microsoft To Do                      | 공식 문서에 없음 [M1][M5]                                                                | 공식 문서에 없음                                                                                     | 공식 문서에 없음                                               | 공식 문서에 없음                                                     | 공식 문서에 없음                                                      | 공식 문서에 없음                                         | 공식 문서에 없음                                                               | 반복 제거만 [M2]                         | 공식 문서에 없음                        |
| Microsoft Planner (To Do 후속, 참고) | **B**. 회차마다 자기 작업 [M4]                                                           | 첫 작업의 기한 기준 [M4]. 지난 회차: 공식 문서에 없음                                                | 공식 문서에 없음                                               | 기한을 바꾸면 그 뒤로 원래 패턴 [M4]                                 | 기한을 지우면 시리즈 중단 [M4]                                        | 현재 회차만 보임 [M4]                                    | 회차끼리 세부·설정 공유 [M4]                                                   | 기한 제거 [M4]                           | 공식 문서에 없음                        |
| Google Tasks · Calendar              | 완료는 "Completed"에, 다음 회차는 지정일에 나타남 [G1]                                   | 공식 문서에 없음                                                                                     | 공식 문서에 없음                                               | Tasks: 반복 정보=전체, 날짜=다음 회차만. Calendar: 이 회차/전체 [G1] | Tasks는 전체만. 한 회차는 Calendar에서(이 회차/이후/전체) [G1][G2]    | 캘린더에 다가올 회차 일부만 [G1][G3]                     | 하위 작업이 있으면 반복 불가 [G2][G3]                                          | 안 끝남/날짜/횟수. 멈추면 재개 불가 [G1] | 공식 문서에 없음                        |
| Asana                                | **B**. 완료하면 다음 기한으로 자기를 복제 [S1]                                           | 설정한 간격 기준. Periodically=마지막 완료일 기준 [S1]. 매일 반복의 빈 날은 "의도된 설계"(직원) [S2] | 일반 작업은 되돌릴 수 있음. 복제본 처리: 공식 문서에 없음 [S1] | 공식 문서에 없음                                                     | 반복 제거·기한 제거로 멈춤 [S1]. 회차 삭제: 공식 문서에 없음          | 캘린더엔 다음 한 번만 [S1]                               | 댓글 빼고 하위 작업까지 복사. 하위도 반복이면 기하급수로 복제 [S1]             | 반복 제거·기한 제거 [S1]                 | 공식 문서에 없음                        |
| OmniFocus 4 (추가)                   | **B**. 완료하면 다음 회차를 생성 [O1]                                                    | Regularly / From Completion. catch-up을 끄면 과거 회차도 생김 [O1]                                   | 완료일을 고쳐도 다음 회차는 그대로 [O1]                        | 이번 조사에서 확인 안 함                                             | 버릴 때 "이번 회차 건너뛰기 / 전부 버리기" [O1]                       | 이번 조사에서 확인 안 함                                 | 반복 프로젝트를 완료하면 안의 할 일을 다시 진행 중으로. 중첩 반복 경고 [O1]    | 안 끝남/날짜/횟수 [O1]                   | 이번 조사에서 확인 안 함                |
| RFC 5545 · 8984                      | 정하지 않음. COMPLETED는 하나, 회차는 RECURRENCE-ID로 가리킴 [R1]. 8984는 분할 제안 [R2] | 완료 기준 반복 문법 없음 [R1]                                                                        | 해당 없음                                                      | RECURRENCE-ID 덮어쓰기, RANGE=THISANDFUTURE [R1]                     | EXDATE [R1]                                                           | 해당 없음                                                | VTODO 중첩 불가, RELATED-TO로 연결 [R1]                                        | UNTIL 또는 COUNT [R1]                    | 해당 없음                               |

## 질문별 상세

### 1. 완료하면 어떤 모양이 되나, 완료한 회차는 어디에 보이나

- **Todoist — A.** "Todoist moves it to its next date automatically and logs the completion in Reporting." 완료한 회차는 프로젝트의 완료 목록에 나오지 않는다: "The task won't appear in a project's list of completed tasks, but every completion is logged in Reporting." ([T2]) 보기의 표시 옵션에서 Completed tasks를 켜면 완료 회차가 Today·Upcoming(모든 레이아웃)과 프로젝트(캘린더 레이아웃만)에 보인다([T3]). 이 완료 회차는 "a record of work you've already finished, not a task you can pick back up"이다([T2]).
- **TickTick — 공식 문서에 없음.** 단서는 두 가지다.
  - FAQ: "you cannot modify future recurring tasks until the current recurrence is completed" ([K2]).
  - 2020 공식 블로그: Completion Date 유형은 "the next recurrence will appear when a task was last completed", Due Date 유형은 "your next task will appear on time, no matter if you've completed this current cycle or not" ([K4]). Due Date 유형에서 이전 회차가 열린 채로 다음 회차가 따로 생기는지는 이 문장만으로는 알 수 없다.
  - 완료한 회차가 어디에 남는지는 공식 문서에 없다.
- **Things 3 — 템플릿+사본.** "Behind every repeating to-do or project is a template." "Every time a repeating item appears in Today, it's a copy made from this template." ([H1]) 템플릿 메뉴에 이전 사본으로 가는 Show Previous Copy가 있다([H1]). 그래서 완료한 사본도 남는 것으로 보인다(추론). 어느 목록에 보이는지는 공식 문서에 없다.
- **Apple 미리 알림 (macOS 27 사용 설명서) — 겉보기 B.** "the reminder for that day moves to the completed section of the list." "The reminder for the next repeat date appears in the reminders list." ([A1]) 내부에서 같은 항목인지 새 항목인지는 공식 문서에 없다.
- **Microsoft To Do — 공식 문서에 없음.** 도움말은 반복을 거는 법과 지우는 법만 쓴다([M1], [M2]). Graph API의 todoTask 리소스도 `recurrence` 속성을 "The recurrence pattern for the task."라고만 정의한다([M5]). 참고로 Microsoft는 "Microsoft To Do apps will retire on June 30, 2027."이라고 공지했고, 회사·학교 계정은 Planner로 안내한다([M3]).
- **Microsoft Planner (참고) — B.** 각 회차는 "Appears as its own task"이고 "Can be completed, tracked, and filtered independently"다([M4]). 새 Planner는 "When you mark it as complete, the next scheduled occurrence appears automatically."라고 쓴다. 이전 Planner는 "The next instance in the recurring series is created only after the preceding instance has been marked as complete."라고 쓴다([M4]).
- **Google Tasks · Calendar — 겉보기 B, 회차를 하나씩 다룸.** 완료한 것은 목록 아래 "Completed"에서 보이고, "The next instance of your repeating task appears in your task list on the date specified."다([G1]). Calendar에서는 회차 하나만 지우거나 고칠 수 있다([G1]). 회차가 미리 만들어진 객체인지 계산한 것인지는 공식 문서에 없다. Google Tasks API 레퍼런스에는 반복을 나타내는 필드가 아예 없다([G4]).
- **Asana — B.** "Once you mark a recurring task completed, it will duplicate itself for the next time the recurring task is set to be due." ([S1])
- **OmniFocus 4 — B.** "entering a date and time in an empty Completed field will generate the next occurrence" ([O1]).
- **RFC 5545 — 정하지 않음.**
  - VTODO 문법에서 `completed`는 "OPTIONAL, but MUST NOT occur more than once"다([R1] 3.6.2). 반복 VTODO 하나에 완료 시각을 하나만 적을 수 있다.
  - RECURRENCE-ID는 "identify a specific instance of a recurring "VEVENT", "VTODO", or "VJOURNAL"" 하는 속성이고, 값은 그 회차의 원래 DTSTART다([R1] 3.8.4.4).
  - 그래서 회차별 완료를 적으려면 같은 UID에 RECURRENCE-ID를 단 별도 VTODO(덮어쓰기)에 STATUS:COMPLETED와 COMPLETED를 다는 수밖에 없다(문법에서 읽은 추론). RFC 본문에 이 절차는 없다.
  - RFC 5545 정오표에도 반복 VTODO의 완료를 다룬 항목이 없다([R4]). 2026-10에 나온 RFC 10051 "Task Extensions to iCalendar"도 반복을 다루지 않는다. 본문에 recur·RRULE·instance·repeat가 한 번도 나오지 않는다([R3]).
- **JSCalendar (RFC 8984) — 두 방법을 적어 둠.** 반복 Task에서 한 회차의 진행 시각을 기록하는 방법으로 두 가지를 든다([R2] 5.2.6).
  1. `recurrenceOverrides`에 회차별로 덮어쓴다. 다만 "this could produce a long list of timestamps for regularly recurring tasks."
  2. "split the Task into a current, single instance of Task with this instance progress update time and a future recurring instance."
  - 나눌 때 원래 객체는 직전 회차에서 끊고, 새 객체가 나머지를 맡는다. 원래 객체에는 `next`, 새 객체에는 `first` 관계를 단다([R2] 4.1.3). 2번은 B와 같은 모양이다.

### 2. 늦게 완료하면 다음 날짜는 어떻게 정하나, 지난 회차는 쌓이나

- **Todoist**
  - `every`: "The next date is calculated from the task's date, not from the day you complete it." `every!`: "The next date is calculated from the day you complete the task." ([T1])
  - "Todoist only schedules recurring tasks on future dates." 늦게 완료하면 "Todoist moves the task to a future date instead of another overdue one." ([T1])
  - 예: 어제 예정인 매일 할 일을 오늘 완료하면 "the task won't move to today." "It will instead shift the date to the following day." ([T2])
  - 건너뛰는 경우: "Todoist usually skips an occurrence only when you: Reschedule the task past its next occurrence. Complete the task after its next occurrence has already passed." ([T2]) 그래서 지난 회차는 쌓이지 않고 건너뛴다.
  - "every Monday"처럼 요일 반복을 늦게 끝낸 예는 공식 문서에 없다.
- **TickTick**
  - Custom 반복에 By Due Dates / By Completion Dates / By Specific Dates가 있다([K1]).
  - By Completion Dates: "the next reminder time calculated based on the time the previous task was completed." 예: 사흘마다 운동, 금요일 회차를 토요일에 하면 "the next reminder will be on Tuesday (three days later)." ([K1])
  - 지난 회차가 쌓이는지 건너뛰는지는 공식 문서에 없다.
  - 같은 글의 FAQ는 종료 조건 차이를 늦은 완료 예로 설명한다. 매월 1일 할 일을 3일에 끝내면 "With "Repeat Ends On", the next task reminder will still be on the 1st." "With "Repeat Ends After xx times", the next task reminder will be on the 3rd." ([K1]) 종료 조건이 다음 날짜 계산을 바꾸는 것처럼 읽히지만, 왜 그런지는 설명하지 않는다.
- **Things 3**
  - 정기(regular): "it doesn't matter if or when you complete the current copy." 20일 청구서를 27일에 내도 다음 사본은 다음 달 20일이다([H2]).
  - 팁: "Be careful with daily fixed-schedule to-dos. If you miss a day, you'll end up with multiple copies stacking up in Today." ([H2]) **놓친 사본이 쌓인다.**
  - 완료 후(after completion): "a to-do is only repeated after you've checked off its current copy." 수요일 것을 토요일에 하면 "the next copy will be created on the following Saturday." 이유: "The repeating pattern adapts to the changed circumstances to ensure the duration between repeats stays the same." ([H2])
- **Apple 미리 알림 — 공식 문서에 없음.**
- **Microsoft To Do — 공식 문서에 없음.** Planner는 "Repeat will be based on the initial task's due date timing."이라고 쓴다([M4]). 지난 회차를 어떻게 하는지는 공식 문서에 없다.
- **Google Tasks · Calendar — 공식 문서에 없음.**
- **Asana**
  - 일반 반복: "The interval you've set for your task's recurrence will determine the new due date." Periodically: "Due dates for periodically recurring tasks are determined by the date the task was last completed." ([S1])
  - **직원 답변(2017-03-14, Asana 팀):** 매일 반복을 월요일에 못 하고 화요일에 완료하자 새 회차가 수요일로 잡혀 화요일이 빈다는 질문이었다. 직원은 "the recurring task due dates are setup this way by design"이라고 답하고 Periodically를 권했다. 이유로 "my tasks don't get crowded close together"를 들었다([S2]). 9년 전 답변이라 지금 동작은 다를 수 있다.
  - **직원 답변(2020-05-13, Asana 팀):** Periodically는 "the next task will be created to repeat X days after you have completed the current task" ([S3]).
- **OmniFocus 4**
  - Regularly는 다음 회차를 "regardless of when this occurrence is completed" 정한다. From Completion은 완료 시각 기준이다([O1]).
  - "Catch up automatically"(Regularly에서만): 끄면 "Completing or Dropping an action or project will create the next occurrence following the schedule you have set. This may create an occurrence in the past." 켜면 "skipping all occurrences in the past", "This will always create an occurrence in the future." ([O1])
  - 놓친 회차를 건너뛸지 차례로 받을지를 **사용자 옵션**으로 둔 앱은 조사한 중 OmniFocus뿐이다.
- **RFC 5545**
  - 반복 집합은 DTSTART에서 펼친다: "The "DTSTART" property defines the first instance in the recurrence set." ([R1] 3.8.5.3)
  - RECUR 문법의 부분은 FREQ·UNTIL·COUNT·INTERVAL·BYxxx·WKST이고, 완료 시각을 기준으로 삼는 부분은 없다([R1] 3.3.10). 그래서 "완료 후 N일" 반복은 표준으로 적을 수 없다(추론).
  - 참고로 DTSTART·DUE가 없는 VTODO는 "a to-do that will be associated with each successive calendar date, until it is completed"다([R1] 3.6.2). 반복이 아니라 완료할 때까지 날마다 따라오는 할 일이다.

### 3. 완료한 회차의 체크를 풀면 이미 생긴 다음 회차는 어떻게 되나

- **Todoist — 체크 해제를 막았다.** "You can't uncomplete a completed recurring task." 완료 회차를 누르면 "Todoist opens the current task."다. Reporting에서도 "you can't edit or uncomplete tasks displayed in Reporting."이다([T3]). 유일한 길은 완료 직후 몇 초 뜨는 Undo다(9번, [T2]).
- **Apple 미리 알림.** 완료한 미리 알림은 미완료로 표시할 수 있고 목록으로 돌아온다. "If the reminder was set to have repeated notifications, that setting is removed." ([A1]) 이 문장의 "repeated notifications"는 반복 일정이 아니라 알림을 되풀이하는 기능이다. 이미 나타난 다음 회차가 어떻게 되는지는 공식 문서에 없다.
- **Asana.** 일반 작업은 "You can mark a task incomplete again if there is still work to be done"이다([S1]). 이미 만든 복제본이 어떻게 되는지는 공식 문서에 없다.
- **OmniFocus 4.** 완료 상태를 다른 상태로 바꾸면 완료일이 지워진다. 반복 항목은 "Completing a repeating item and then adjusting the Completed Date will not change the next occurrence, as it has already been created."다([O1]). 미완료로 되돌릴 때 다음 회차가 어떻게 되는지는 공식 문서에 없다.
- **TickTick, Things 3, Microsoft To Do · Planner, Google — 공식 문서에 없음.**
- 정리: 조사한 어느 앱도 "체크를 풀면 이미 생긴 다음 회차를 어떻게 한다"를 문서에 쓰지 않았다.

### 4. 편집: 규칙 바꾸기, 한 회차만 바꾸기

- **Todoist**
  - "Editing the recurring date in the text box at the top of the scheduler changes the whole pattern." ([T1])
  - "Selecting a date below the date field reschedules only the next occurrence." 시각 옵션도 다음 회차만 바꾼다. "The task returns to its usual pattern after you complete it." ([T1])
  - 한 회차를 옮긴 뒤 다음 날짜는 규칙 종류에 따라 다르다. 절대 패턴(`every Tues`)은 "the task snaps back to its fixed schedule after completion"이고, 상대 패턴(`every week`)은 "the next recurrence is calculated from the rescheduled date"다([T1]).
  - 주의: "If you type a new date directly into the task name, you'll replace the recurring date entirely and lose the recurrence." ([T1])
  - "이 회차와 이후 회차" 같은 선택지는 공식 문서에 없다.
- **TickTick.** 캘린더에서 날짜·시각을 바꾸고 팝업에서 "Only this Recurrence"를 고른다([K1]). 전체나 이후 회차를 고치는 법은 공식 문서에 없다.
- **Things 3**
  - 템플릿을 고쳐야 이후 사본이 바뀐다. 사본을 고치면 "you have edited the copy of the repeating to-do, not the template"이라 다음 사본에 이어지지 않는다([H1]). 템플릿 메뉴에 Edit Rule이 있다([H1]).
  - 3.23(2026-08)부터 정기 반복 할 일의 날짜를 옮기면 두 가지를 고른다. **Make Exception**은 그 사본 하나만 옮긴다. **Update Rule**은 "changes the repeating rule itself, so that all future copies follow the new date."다. 완료 후 반복은 "simply moves to the new date, no questions asked."다([H3], [H4]).
- **Apple 미리 알림 — 공식 문서에 없음.**
- **Microsoft To Do — 공식 문서에 없음.** Planner는 기한을 바꾸면 "the original recurrence pattern continues for all tasks planned to be due after that date"이고 "Tasks with planned due dates preceding that date will not be created."라고 쓴다([M4]).
- **Google Tasks · Calendar.** Tasks에서는 "To edit the date and time for all tasks in a series, at the bottom of the task, click the repetition info."이고, "To change the date and time of the next repeating task in a series, click the date."다. Calendar에서는 "This task" 또는 "All tasks"를 고른다([G1]).
- **Asana — 공식 문서에 없음.** 회차가 각각 별도 작업이므로 한 회차를 고치는 것은 그 작업을 고치는 것이다(추론).
- **RFC 5545**
  - 한 회차를 바꿀 때는 RECURRENCE-ID를 단 덮어쓰기 컴포넌트를 쓰고, 값은 원래 시각으로 둔다: "if the intent is to change a Friday meeting to Thursday, the DATE-TIME is still set to the original Friday meeting." ([R1] 3.8.4.4)
  - "이 회차와 이후"는 `RANGE=THISANDFUTURE`로 적는다([R1] 3.8.4.4).
  - JSCalendar는 "this and future" 변경을 객체 분할로 처리한다([R2] 4.1.3).

### 5. 삭제: 한 회차 vs 시리즈 전체

- **Todoist.** 삭제는 할 일 전체이고 "Careful! There's no option to undo task deletion."이다. 삭제 절에 반복 할 일 이야기는 없다([T5]). 한 회차만 지우는 기능은 공식 문서에 없다. 비슷한 것으로 Postpone("move the task to its next future occurrence", [T1])과 반복을 끝내는 Complete forever([T2])가 있다.
- **TickTick.** 이번 회차는 건너뛸 수 있다. 모바일은 "Swipe left on the recurring task and click "Skip the recurrence" in the date pop-up window."다([K2]). 한 회차 삭제와 전체 삭제는 공식 문서에 없다.
- **Things 3.** 삭제는 공식 문서에 없다. 대신 Stop은 "turn your template into a regular to-do and stop new copies from being created"이고, Pause는 Resume할 때까지 새 사본을 만들지 않는다([H1]).
- **Apple 미리 알림.** 지운 미리 알림은 "Deleted reminders are moved to the Recently Deleted list, where they remain for 30 days."다([A3]). 한 회차와 시리즈를 나누는 법은 공식 문서에 없다.
- **Microsoft To Do — 공식 문서에 없음.** Planner는 "Removing the due date on a task removes the recurrence and the series is discontinued."라고 쓴다([M4]).
- **Google Tasks · Calendar.** Tasks는 "For repeating tasks, click Delete all."만 있다([G2]). "To delete a single task from a repeating series, you must use Google Calendar." Calendar에서는 "This task", "This and following tasks", "All tasks" 중에서 고른다([G1]).
- **Asana.** 반복을 멈추는 법만 있다. "remove repeat option"을 누르거나 "removing the entire due date from the task will stop the task from repeating again."이다([S1]). 회차 삭제는 공식 문서에 없다.
- **OmniFocus 4.** 반복 항목을 버리면(Drop) "after prompting you to choose between skipping this occurrence or dropping the item completely" 다음 회차를 만든다. End를 Never로 두면 "Continues until you Delete or Drop the item."이다([O1]).
- **RFC 5545.** EXDATE로 회차를 반복 집합에서 뺀다: "excluding any start DATE-TIME values specified by "EXDATE" properties" ([R1] 3.8.5.3).

### 6. 아직 없는 미래 회차를 다가올 일 보기·캘린더에 보여 주나

- **Todoist.** "A task's future occurrences are hidden by default." Upcoming·프로젝트·필터·라벨에 캘린더 레이아웃을 걸고 Display 메뉴에서 Future occurrences를 켜면 보인다([T1]). 미래 회차를 다르게 그리는지는 공식 문서에 없다.
- **TickTick.** 캘린더 보기 옵션에서 "Show All Repeat Cycles"(다른 곳에서는 "Show Future Cycles")를 켜면 "display repeated tasks on the calendar according to their repeat cycle"이다([K3]). 다만 현재 회차를 끝내기 전에는 미래 회차를 고칠 수 없다([K2]).
- **Things 3.** "view repeating templates and their copies in the Upcoming list or their parent project or area"([H1]). 3.23부터 생성된 사본에 작은 회색 반복 아이콘이 붙고, Repeating 목록에서 반복 할 일과 이미 만든 다음 사본을 함께 본다([H3]).
- **Apple 미리 알림.** iPhone 캘린더 앱에서 "If you set a scheduled reminder to repeat, future instances are dimmed and can only be marked complete after the most current instance is marked complete."다([A4]). 미리 알림 앱의 Scheduled 목록에서 어떻게 보이는지는 공식 문서에 없다.
- **Microsoft To Do — 공식 문서에 없음.** Planner는 "Planner shows only the current occurrence of a recurring task."다([M4]).
- **Google Tasks · Calendar.** "A limited number of upcoming recurring tasks appear at one time on your Calendar grid."([G1]) 시간이 지나면 "new ones will be added automatically"다([G3]).
- **Asana.** "it will only appear on your calendar the next time the task is due, not every single time the recurring task is due in the future"([S1]).

### 7. 컨테이너(프로젝트·목록) 안에서, 진행률, 하위 항목

- **진행률 같은 개수 표시와 반복의 관계를 문서에 쓴 앱은 없다.** 가장 가까운 것은 Todoist의 "The task won't appear in a project's list of completed tasks"다([T2]).
- **Todoist.** 완료해도 "stays in its project rather than disappearing until the next occurrence"다([T2]).
  - 하위 작업: Reset sub-tasks를 켜면 "Todoist re-adds the same sub-tasks to the next occurrence of the parent task every time you complete it."이고, 끄면 "the parent task moves to its next occurrence, but the sub-tasks don't come back."이다([T2]).
  - 제한: "You can only reset up to 30 sub-tasks." 하위의 하위는 초기화하지 않고, "When sub-tasks are reset, their order is not preserved."다. Complete forever는 "completes the recurring parent task and all its sub-tasks permanently."다([T4]).
- **TickTick — 공식 문서에 없음.**
- **Things 3.**
  - 반복 프로젝트는 "This project becomes the template Things will use for every future copy."다([H1]).
  - "If a to-do lives inside a repeating project, it can't have its own repeating schedule."([H1])
  - 체크리스트: "You can't complete checklist items inside the repeating template, only inside the copy." 템플릿의 체크리스트를 고치면 이후 사본에 반영된다([H1]).
  - 프로젝트를 완료할 때 그 안의 반복 할 일이 어떻게 되는지는 공식 문서에 없다.
- **Apple 미리 알림 — 공식 문서에 없음.**
- **Microsoft To Do — 공식 문서에 없음.** Planner 회차는 "Shares the same task details and settings"다([M4]).
- **Google Tasks · Calendar.** "Tasks with subtasks can't repeat."([G2], [G3]) "Shared tasks and subtasks can't be set to repeat." "Recurring tasks can't be moved to other task lists."([G1])
- **Asana.** "All fields (except task comments) are copied over when a recurring task copies itself, including subtasks." "If you set a parent task to repeat, do not set any of its subtasks to repeat as well. Doing so will result in the recurring subtask duplicating exponentially." ([S1])
- **OmniFocus 4.** 반복 프로젝트나 작업 그룹을 완료하면 새 회차를 만들면서 "updating all Action Groups or Actions that it contains from Completed or Dropped to Active"한다. 반복이 겹치면 "can also lead to unexpected results"이므로 "make sure that every Action is part of only one repetition"하라고 쓴다([O1]).
- **RFC 5545.** "The "VTODO" calendar component cannot be nested within another calendar component." 다른 컴포넌트와는 RELATED-TO로만 잇는다([R1] 3.6.2).

#### ADR 0003의 인용 확인

ADR 0003은 "Google Calendar는 하위 작업이 있는 할 일을 반복할 수 없게 막아 두었고, Asana는 하위 작업이 기하급수로 복제된다고 경고한다"고 쓴다.

- **Google: 맞다.** Google Calendar 도움말 "Create & manage tasks in Google Calendar"에 "Tasks with subtasks can't repeat."이 있다([G3]). Google Tasks 도움말에도 같은 문장이 있다([G2]).
- **Asana: 조건이 빠졌다.** Asana가 경고한 것은 **부모를 반복으로 두고 그 하위 작업도 반복으로 둘 때** 하위 작업이 기하급수로 복제된다는 것이다([S1]). 반복하는 부모에 보통 하위 작업이 있을 때는 회차마다 하위 작업이 한 벌씩 복사될 뿐이다("including subtasks", [S1]). ADR의 결론(하위 항목이 있는 단위를 반복하면 복제 문제가 생긴다)은 그대로 성립한다. OmniFocus도 중첩 반복을 경고하고([O1]), Todoist는 하위 작업을 다음 회차에 다시 넣을지 옵션으로 두었다([T4]).
- 근거로 읽은 Asana 문서는 2022 보관본이다. 지금 Asana 도움말([S4])에서도 같은 문구인지는 확인하지 못했다.

### 8. 시리즈를 끝내는 법

- **Todoist.** 시작일 `every 2 weeks starting 3 January`, 종료일 `everyday until aug 3`, 기간 `everyday for 3 weeks`([T1]). 그리고 Complete forever([T2]). 횟수로 끝내는 법은 공식 문서에 없다.
- **TickTick.** "Repeat Ends On"(날짜)과 "Repeat Ends After xx times"(횟수). 둘 다 없으면 "Common recurring tasks are repeated indefinitely."다([K1]).
- **Things 3.** 종료일은 정기 반복에만 있다. "Once the course is over, the to-do stops appearing automatically — nothing to clean up."([H2]) 그 밖에 Stop과 Pause가 있다([H1]). 횟수로 끝내는 법은 공식 문서에 없다.
- **Apple 미리 알림.** End Repeat에서 On Date를 고른다([A2]). 횟수로 끝내는 법은 공식 문서에 없다.
- **Microsoft To Do.** 반복 제거만 있다(Windows "Never repeat", iOS "Remove" 등, [M2]). 종료일과 횟수는 공식 문서에 없다. Planner는 기한을 지우면 시리즈가 끝난다([M4]).
- **Google Tasks · Calendar.** Never / On(날짜) / After(횟수)를 고른다. 도중에 Stop repeating할 수 있지만 "If you stop a series of tasks from repeating, you can't set it to repeat again."이다([G1]).
- **Asana.** remove repeat option, 또는 기한 전체를 지운다([S1]). 종료일과 횟수는 공식 문서에 없다.
- **OmniFocus 4.** Never / On Date / After(횟수). catch-up이 켜져 있으면 "that number will only decrease if you Complete or Drop an occurrence"다. 건너뛴 회차는 세지 않는다는 뜻이다([O1]).
- **RFC 5545.** RRULE의 UNTIL 또는 COUNT. "they MUST NOT occur in the same 'recur'"이라 둘을 함께 쓸 수 없다([R1] 3.3.10).

### 9. 완료 직후 실행 취소

- **Todoist.** "When you complete a task with a recurring date, an Undo pop-up will appear in the bottom-left of Todoist." "This pop-up lasts for just a few seconds." "The recurring date will shift back to whatever it was before you completed it." "If you've completed a task, and the Undo option is no longer visible, you can no longer revert it." ([T2])
- **나머지 앱 — 공식 문서에 없음.** OmniFocus는 이번 조사에서 확인하지 않았다.

## Tasker에 주는 시사점

먼저 Tasker 쪽 사정을 적어 둔다. 모두 지금 저장소의 문서에서 가져왔다.

- [GLOSSARY](../../GLOSSARY.md)(작업 중 변경분)는 반복 규칙을 "원래 예정일을 기준으로 센다"고 정의한다. 조사한 앱의 기본값(Todoist `every`, Things 정기, TickTick By Due Date, Asana 일반 반복, Planner, OmniFocus Regularly)과 같은 쪽이다. 그 앱들은 대부분 완료일 기준을 옵션으로 함께 둔다.
- 명세 3.1: "밀린 할 일의 예정일은 자동으로 바꾸지 않는다." 4.3: 업무를 완료하면 남은 할 일도 함께 완료한다. 8장: 완료된 업무에는 할 일을 새로 넣을 수 없다.
- 진행률은 "업무에 속한 할 일 중 완료한 수와 전체 수"다. 완료 목록은 "완료 체크한 일을 모아 보는 범위"다.
- v2에 휴지통과 실행 취소가 들어온다.

### A — 같은 할 일의 예정일을 옮긴다

**택한 앱:** Todoist만 문서로 확인된다([T2]).

**Todoist가 풀어야 했던 문제와 해법**

| 문제                                        | Todoist의 해법                                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 완료한 회차가 할 일로 남지 않는다           | Reporting에 완료일을 따로 기록하고, 보기 옵션을 켜면 완료 회차를 그 날짜에 그려 준다([T2], [T3]). 프로젝트 완료 목록에는 넣지 않는다([T2]) |
| 체크를 풀면 무엇을 되돌리나                 | 체크 해제를 막았다. 완료 회차는 "기록"이라고 정의했다([T2], [T3]). 대신 몇 초짜리 Undo로 날짜를 되돌린다([T2])                             |
| 늦게 끝내면 다음 날짜도 이미 지났을 수 있다 | 늘 미래 날짜로 보내고 지난 회차는 건너뛴다([T1], [T2]). 완료일 기준이 필요하면 `every!`([T1])                                              |
| 이번 회차만 다른 날로                       | 날짜 고르기는 다음 회차만 바꾸고, 완료하면 규칙으로 돌아온다([T1])                                                                         |
| 하위 항목                                   | 다음 회차에 하위 작업을 다시 넣을지 옵션으로 둔다([T2], [T4])                                                                              |

**Tasker에 대입하면 (추론)**

- 완료 목록과 진행률은 "완료한 할 일"을 센다. A에서는 반복 할 일을 완료해도 완료한 할 일이 생기지 않는다. Todoist처럼 완료 기록을 따로 두지 않으면 완료 목록에 아무것도 남지 않고, 업무 진행률은 반복 할 일을 늘 "미완료 1개"로 센다.
- 실행 취소는 예정일을 되돌리는 한 번의 변경이라 단순하다. Todoist도 그렇게 한다([T2]).
- "원래 예정일 기준"만으로는 부족하다. "늘 미래로 보낸다"를 함께 정하지 않으면, 매일 반복을 사흘 늦게 끝냈을 때 다음 예정일이 어제가 되어 바로 밀린 할 일이 된다.

### B — 완료한 회차는 남기고, 다음 회차를 새 할 일로 만든다

**택한 앱:** Asana([S1]), Microsoft Planner([M4]), OmniFocus([O1])는 문서에 그렇게 쓴다. Apple 미리 알림([A1])과 Google Tasks([G1])는 겉보기 동작이 그렇다. Things의 완료 후 반복도 열린 사본이 늘 하나다([H2]).

**풀어야 했던 문제와 해법**

| 문제                                 | 앱들의 해법                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 새 회차에 무엇을 복사하나            | Asana는 댓글만 빼고 하위 작업까지 다 복사한다([S1]). Planner는 회차끼리 세부·설정을 공유한다([M4])                                                     |
| 하위 항목도 반복하면 복제가 폭발한다 | Asana는 경고만 한다([S1]). OmniFocus는 "한 할 일은 한 반복에만" 넣으라고 한다([O1]). Google은 하위 작업이 있으면 반복을 막는다([G2], [G3])             |
| 미래 회차를 실물로 둘까              | 두지 않는다. Asana는 캘린더에 다음 한 번만, Planner는 현재 회차만 보인다([S1], [M4]). 이전 Planner는 앞 회차를 완료해야 다음 회차를 만든다([M4])       |
| 늦게 끝냈을 때 밀린 날               | Asana 직원은 매일 반복의 빈 날을 "의도된 설계"라 했다([S2]). OmniFocus는 catch-up을 옵션으로 둔다([O1])                                                |
| 완료일을 고치거나 체크를 풀 때       | OmniFocus는 "완료일을 고쳐도 다음 회차는 이미 만들어졌으니 그대로"라고만 쓴다([O1]). 체크 해제 때 다음 회차를 어떻게 하는지는 아무도 문서화하지 않았다 |
| 회차들을 한 시리즈로 묶기            | 앱 문서에는 없다. JSCalendar는 나눈 객체끼리 `next`/`first` 관계로 잇는다([R2] 4.1.3)                                                                  |

**Tasker에 대입하면 (추론)**

- 완료 목록에 회차마다 완료한 할 일이 남는다. 대신 업무 진행률의 전체 수가 회차마다 늘어난다. 예를 들어 12주짜리 업무에 매주 반복 할 일이 있으면, 끝날 무렵 진행률에 그 할 일만 13개가 들어간다. 이 셈이 원하는 것인지 정해야 한다. 진행률과의 관계를 문서화한 앱은 없었다.
- 체크를 풀면 이미 만든 다음 회차를 지울지 남길지 Tasker가 직접 정해야 한다. 참고할 공식 문서가 없다.
- 명세 4.3과 부딪힌다. 업무를 완료하면 남은 반복 할 일도 함께 완료되고, B에서는 그 순간 다음 회차가 완료된 업무 안에 새로 생긴다. 이는 명세 8장 "완료된 업무에는 할 일을 새로 넣을 수 없다"와 맞지 않는다. Todoist의 Complete forever처럼 "시리즈를 끝내며 완료"하는 길이 필요할 수 있다. 컨테이너 완료와 반복의 관계를 문서화한 앱은 없었다.
- 메모 복사를 정해야 한다. Tasker는 하위 할 일 대신 메모 안의 마크다운 체크박스를 쓴다(ADR 0003). 메모를 그대로 복사하면 체크한 상자도 체크된 채로 복사된다. Todoist(하위 작업 초기화 옵션, [T4])와 Things(체크리스트는 사본에서만 체크, [H1])가 같은 문제를 따로 다뤘다.
- 실행 취소는 "완료"와 "새 할 일 만들기" 두 변경을 한 번에 되돌려야 한다.

### C — 미래 회차 여러 개를 미리 별도 할 일로 만든다

**택한 앱:** 조사한 앱 중 미래 회차 여러 개를 미리 열린 할 일로 만드는 곳은 없다. 가까운 것은 둘이다.

- Google Calendar는 다가올 회차 일부를 격자에 보이고 시간이 지나며 더하며, 회차 하나씩 지우거나 고칠 수 있다([G1], [G3]). 그 회차들이 미리 만든 객체인지 계산한 것인지는 공식 문서에 없다.
- Things의 정기 반복은 사본을 미리가 아니라 그날 만든다. 다만 완료와 무관하게 만들어서 놓치면 쌓인다([H2]). 다음 사본 하나를 미리 만드는 Create Next Copy가 있다([H1], [H3]).

다른 앱들은 오히려 미래 회차를 실물로 다루지 못하게 막았다. TickTick은 현재 회차를 끝내기 전에 미래 회차를 고칠 수 없다([K2]). Apple은 미래 회차를 흐리게 그리고 현재 회차를 끝낸 뒤에만 완료하게 한다([A4]). Planner는 현재 회차만, Asana는 다음 한 번만 보인다([M4], [S1]).

**C에서 생기는 문제와 앱들이 쓴 해법**

| 문제                            | 해법                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 놓친 회차가 쌓인다              | Things는 매일 정기 반복을 조심하라고 경고만 한다([H2]). OmniFocus는 catch-up 옵션으로 건너뛴다([O1])                                             |
| 규칙을 바꾸면 이미 만든 회차는? | Things 3.23은 Make Exception과 Update Rule로 가른다([H3]). Google Calendar는 이 회차/이후/전체로 가른다([G1]). RFC는 `RANGE=THISANDFUTURE`([R1]) |
| 미래 회차를 먼저 완료하면?      | Things 3.23은 일찍 완료를 허용하고 다음 사본은 기존 규칙대로 둔다([H3]). Apple·TickTick은 막는다([A4], [K2])                                     |

**Tasker에 대입하면 (추론)**

- 다음 7일 범위와 캘린더 뷰에 미래 회차를 보이려고 C가 필요하지는 않다. Todoist·TickTick·Apple은 계산한 회차를 그리기만 한다([T1], [K3], [A4]). 실물과 구분해 그린 예는 Apple의 흐리게([A4])와 Things의 회색 반복 아이콘([H3])이다.
- C로 가면 Things가 경고한 "쌓임"이 그대로 온다. 명세 3.1 "밀린 할 일의 예정일은 자동으로 바꾸지 않는다"와 겹치면, 매일 반복을 놓친 날만큼 오늘 범위 맨 위에 밀린 할 일이 쌓인다.

### 템플릿+사본 (Things 3)

- 규칙과 원본 내용은 숨은 템플릿이 들고, Today에 나오는 것은 사본이다([H1]). B의 한 변형이다.
- 대가로 "사본을 고쳤는데 다음 회차에 반영이 안 된다"는 혼동을 문서로 설명해야 했다([H1]). 템플릿 전용 메뉴(Edit Rule, Create Next Copy, Show Previous Copy, Pause, Resume, Stop)도 따로 있다([H1]).
- 일찍 완료와 날짜 옮기기는 2026-08의 3.23에서야 들어왔다([H3], [H4]). 블로그에 따르면 그 전에는 Today에 오기 전에 완료할 수 없었다([H3]).

## 공식 문서에서 확인하지 못한 것

- **모든 앱 공통:** 업무·프로젝트의 진행률 같은 개수 표시에 반복 회차를 어떻게 세는지. 컨테이너를 완료할 때 그 안의 반복 할 일이 어떻게 되는지. 체크를 풀 때 이미 생긴 다음 회차를 어떻게 하는지.
- **Todoist:** 한 회차만 지우는 법. "every Monday"처럼 요일 반복을 늦게 끝낸 예. 횟수로 끝내는 법.
- **TickTick:** 완료한 회차가 어디에 남는지. 체크 해제, 한 회차·전체 삭제, 하위 작업, 실행 취소. Due Date 유형에서 지난 회차가 쌓이는지. 웹 변경 기록(changelog) 페이지는 자바스크립트로만 그려서 읽지 못했다.
- **Things 3:** 사본 체크 해제, 사본·템플릿 삭제, 실행 취소, 완료 사본의 위치. 프로젝트를 완료할 때 그 안의 반복 할 일. 완료 후 반복에서 횟수 종료.
- **Apple 미리 알림:** 늦은 완료, 한 회차·전체 편집과 삭제, 하위 항목과 반복, 실행 취소. 체크를 풀 때 다음 회차. Mac 미리 알림 앱에서 미래 회차를 보여 주는 방식.
- **Microsoft To Do:** 반복 설정·제거 말고는 전부. Graph API 문서도 동작을 설명하지 않는다([M5]). Microsoft Q&A에서 찾은 답변은 모두 직원이 아닌 사용자 답변이라 쓰지 않았다.
- **Google Tasks · Calendar:** 늦은 완료와 지난 회차, 체크 해제, 실행 취소. Calendar에 보이는 다가올 회차가 미리 만든 객체인지.
- **Asana:** 현재 도움말 본문([S4]). 체크 해제 때 복제본, 한 회차 편집·삭제, 종료일, 실행 취소. 직원 답변([S2], [S3])은 2017·2020년 것이라 지금 동작과 다를 수 있다.
- **OmniFocus:** 이번 조사에서는 늦은 완료, 체크, 삭제, 끝내기, 컨테이너만 봤다. 편집·미래 회차 표시·실행 취소는 보지 않았다.
- **RFC:** 반복 VTODO 하나를 완료하는 절차. RFC 5545 본문, 정오표, RFC 10051 어디에도 없다.

## 참고 자료

모두 2026-12-09에 읽었다.

| 기호 | 자료                                                                                     | 비고                                               |
| ---- | ---------------------------------------------------------------------------------------- | -------------------------------------------------- |
| [T1] | Todoist Help, "Introduction to recurring dates"                                          |                                                    |
| [T2] | Todoist Help, "Complete a task with a recurring date"                                    |                                                    |
| [T3] | Todoist Help, "View completed tasks in Todoist"                                          |                                                    |
| [T4] | Todoist Help, "Reset a sub-task in Todoist"                                              |                                                    |
| [T5] | Todoist Help, "Introduction to tasks"                                                    |                                                    |
| [K1] | TickTick Help, "Set Up Recurring Tasks"                                                  |                                                    |
| [K2] | TickTick Help, "FAQ"                                                                     |                                                    |
| [K3] | TickTick Help, "Calendar View Options"                                                   |                                                    |
| [K4] | TickTick Blog, "20 Lesser-Known TickTick Features" (2020-12-08)                          | 공식 블로그                                        |
| [H1] | Things Support, "Using Repeating To-Dos"                                                 |                                                    |
| [H2] | Things Support, "Choosing a Repeat Pattern"                                              |                                                    |
| [H3] | Things Blog, "Repeating To-Dos, Refined" (2026-08-19)                                    | 3.23                                               |
| [H4] | Things Support, "Mac Release Notes"                                                      | 3.23 항목                                          |
| [A1] | Reminders User Guide for Mac, "Mark reminders as completed or incomplete on Mac"         | macOS 27                                           |
| [A2] | Reminders User Guide for Mac, "Add or change reminders on Mac"                           | End Repeat                                         |
| [A3] | Reminders User Guide for Mac, "Delete reminders on Mac"                                  |                                                    |
| [A4] | iPhone User Guide, "Use reminders in Calendar on iPhone"                                 |                                                    |
| [M1] | Microsoft Support, "Add due dates and reminders in Microsoft To Do"                      |                                                    |
| [M2] | Microsoft Support, "Use a screen reader to work with tasks in To Do"                     |                                                    |
| [M3] | Microsoft Support, "Moving from Microsoft To Do to Microsoft Planner"                    | To Do 은퇴 공지                                    |
| [M4] | Microsoft Support, "Recurring tasks in Planner"                                          |                                                    |
| [M5] | Microsoft Learn, "todoTask resource type - Microsoft Graph v1.0"                         |                                                    |
| [G1] | Google Tasks Help, "Manage repeating tasks in Google Tasks & Google Calendar" (Computer) |                                                    |
| [G2] | Google Tasks Help, "Add or edit a task" (Computer)                                       |                                                    |
| [G3] | Google Calendar Help, "Create & manage tasks in Google Calendar" (Computer)              |                                                    |
| [G4] | Google Tasks API, "REST Resource: tasks"                                                 |                                                    |
| [S1] | Asana Guide, "Task fields" — 2022-12-30 보관본(Wayback Machine)                          | 공식 문서의 보관본                                 |
| [S2] | Asana Forum, "Is there a way to modify when daily recurring tasks renew?"                | Asana 팀 직원 답변, 2017-03-14                     |
| [S3] | Asana Forum, "Repeat x days after completion"                                            | Asana 팀 직원 답변, 2020-05-13                     |
| [S4] | Asana Help Center, "Schedule Asana tasks: start dates, due dates & times"                | 본문을 읽지 못함                                   |
| [O1] | OmniFocus 4 Reference Manual (4.10.1), "The Inspector"                                   | Repeat 절                                          |
| [R1] | RFC 5545, iCalendar (2009)                                                               | 3.3.10, 3.6.2, 3.8.1.11, 3.8.2.1, 3.8.4.4, 3.8.5.3 |
| [R2] | RFC 8984, JSCalendar (2021)                                                              | 4.1.3, 5.2.6                                       |
| [R3] | RFC 10051, Task Extensions to iCalendar (2026-10)                                        | 반복 언급 없음                                     |
| [R4] | RFC 5545 정오표                                                                          |                                                    |

[T1]: https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV
[T2]: https://www.todoist.com/help/todoist/features/complete-a-task-with-a-recurring-date-dmI6SVqdP
[T3]: https://www.todoist.com/help/todoist/features/view-completed-tasks-in-todoist-J19h2s
[T4]: https://todoist.com/help/articles/6819183940124
[T5]: https://www.todoist.com/help/articles/introduction-to-tasks-080OAXric
[K1]: https://help.ticktick.com/articles/7055782206349770752
[K2]: https://help.ticktick.com/articles/7055792921664028672
[K3]: https://help.ticktick.com/articles/7055782085826445312
[K4]: https://blog.ticktick.com/2020/12/08/20-lesser-known-ticktick-features/
[H1]: https://culturedcode.com/things/support/articles/2803564/
[H2]: https://culturedcode.com/things/support/articles/3743733/
[H3]: https://culturedcode.com/things/blog/2026/08/repeating-to-dos-refined/
[H4]: https://culturedcode.com/things/support/articles/1100684/
[A1]: https://support.apple.com/guide/reminders/mark-reminders-complete-or-incomplete-remndbeda47c/mac
[A2]: https://support.apple.com/guide/reminders/add-or-change-reminders-remndc729e28/mac
[A3]: https://support.apple.com/guide/reminders/delete-reminders-remna83c9566/mac
[A4]: https://support.apple.com/guide/iphone/use-reminders-in-calendar-iph14f1d32a5/ios
[M1]: https://support.microsoft.com/en-us/todo/add-due-dates-and-reminders-in-microsoft-to-do
[M2]: https://support.microsoft.com/en-us/office/use-a-screen-reader-to-work-with-tasks-in-to-do-b890e60c-5d35-44e1-bcc8-859c9c6d5c40
[M3]: https://support.microsoft.com/en-us/planner/to-do-to-planner
[M4]: https://support.microsoft.com/en-us/planner/recurring-tasks-in-planner
[M5]: https://learn.microsoft.com/en-us/graph/api/resources/todotask?view=graph-rest-1.0
[G1]: https://support.google.com/tasks/answer/12132599?hl=en&co=GENIE.Platform%3DDesktop
[G2]: https://support.google.com/tasks/answer/7675838?hl=en&co=GENIE.Platform%3DDesktop
[G3]: https://support.google.com/calendar/answer/9901136?hl=en&co=GENIE.Platform%3DDesktop
[G4]: https://developers.google.com/workspace/tasks/reference/rest/v1/tasks
[S1]: https://web.archive.org/web/20221230235903/https://asana.com/guide/help/tasks/fields
[S2]: https://forum.asana.com/t/is-there-a-way-to-modify-when-daily-recurring-tasks-renew/796
[S3]: https://forum.asana.com/t/repeat-x-days-after-completion/82189
[S4]: https://help.asana.com/s/article/scheduling-tasks-using-start-dates-due-dates-and-times
[O1]: https://support.omnigroup.com/documentation/omnifocus/universal/4.10.1/en/inspector/
[R1]: https://www.rfc-editor.org/rfc/rfc5545
[R2]: https://www.rfc-editor.org/rfc/rfc8984
[R3]: https://www.rfc-editor.org/rfc/rfc10051
[R4]: https://www.rfc-editor.org/errata/rfc5545
