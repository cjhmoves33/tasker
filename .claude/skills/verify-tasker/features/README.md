# 기능 목록

바꾼 코드가 닿는 기능 파일을 고른다. 파일마다 사용자의 동작, 명령, 보여야 할 결과, 함정이 있다. 명령은 저장소 루트에서 `pnpm build` 뒤에 실행한다.

| 기능                                                           | 파일                         | 닿는 코드                                                           |
| -------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| 자연어 빠른 추가(한글 조합, 반복, 업무 마감, 날짜로 읽지 않기) | [quick-add.md](quick-add.md) | `quickAddSentence.ts`, `quickAddEnter.ts`, `ChecklistView.tsx`      |
| 타임라인에서 끌어서 기간 바꾸기(옮기기, 끝 늘이기, 거부, ⌘Z)   | [timeline.md](timeline.md)   | `TimelineView.tsx`, `timelineScale.ts`, 도메인 `timeline`·기간 규칙 |
| 사이드바 태그 줄의 개수와 메뉴(…)                              | [tag-row.md](tag-row.md)     | `Sidebar.tsx`                                                       |

## 아직 기능 파일이 없는 것

필요해지면 `.scratch/v3/human-review.md` "사람이 직접 확인할 것"과 해당 티켓을 보고 같은 모양으로 더한다.

- 상세 패널: 시각 입력칸을 고친 뒤 칸 밖을 누르고 ⌘Z 한 번에 원래 시각(티켓 03), 메모의 체크 상자
- 캘린더 뷰: 월·주·일 뷰에서 끌어서 일정 옮기기(`STATE='{"view":"calendar"}'`)
- 설정: 쉬는 날, 자동 실행 켜기(`LOGIN_ITEM`)
- 휴지통과 복원, 검색(⌘K)
- 내보내기·가져오기: 앱 메뉴로만 시작하므로 `scripts/capture/shot.sh`의 `TASKER_MENU`와 `TASKER_FILE_DIALOG`로 찍는다
