# 기능 목록

바꾼 코드가 닿는 기능 파일을 고른다. 파일마다 사용자의 동작, 명령, 보여야 할 결과, 함정이 있다. 명령은 저장소 루트에서 `pnpm build` 뒤에 실행한다.

| 기능                                                                 | 파일                                 | 닿는 코드                                                           |
| -------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| 자연어 빠른 추가(한글 조합, 반복, 업무 마감, 날짜로 읽지 않기)       | [quick-add.md](quick-add.md)         | `quickAddSentence.ts`, `quickAddEnter.ts`, `ChecklistView.tsx`      |
| 상세 패널(시각을 고치고 ⌘Z 한 번, 반복 할 일의 메모 체크 상자)       | [detail-panel.md](detail-panel.md)   | `DetailPanel.tsx`, 도메인 `task.update`·`task.toggle`               |
| 사이드바와 창 폭(좁은 창에서 숨기기, 다시 연 사이드바, 숨기기 단추)  | [panels.md](panels.md)               | `usePanels.ts`, `panelLayout.ts`                                    |
| 사이드바 태그 줄의 개수와 메뉴(…)                                    | [tag-row.md](tag-row.md)             | `Sidebar.tsx`                                                       |
| 타임라인에서 끌어서 기간 바꾸기(옮기기, 끝 늘이기, 거부, ⌘Z)         | [timeline.md](timeline.md)           | `TimelineView.tsx`, `timelineScale.ts`, 도메인 `timeline`·기간 규칙 |
| 캘린더에서 끌어서 일정 옮기기(할 일, 업무 막대, 주 뷰의 시간 칸, ⌘Z) | [calendar.md](calendar.md)           | `CalendarView.tsx`, 도메인 `calendar`·`task.move`·`project.move`    |
| 설정(쉬는 날 더하기·빼기와 ⌘Z, 자동 실행 켜기·승인 필요)             | [settings.md](settings.md)           | `SettingsDialog.tsx`, `loginItem.ts`, 도메인 `dayOff.*`             |
| 휴지통과 검색(지우기, 복원, 찾아 열기)                               | [trash-search.md](trash-search.md)   | `useTrash.tsx`, `SearchPalette.tsx`, 도메인 `search`·`task.restore` |
| 리스트와 태그 만들기·이름 바꾸기                                     | [lists-tags.md](lists-tags.md)       | `Sidebar.tsx`, `ChecklistView.tsx`, 도메인 `area.*`·`tag.rename`    |
| 다크 모드(주요 화면에 밝은 덩어리가 없는지)                          | [dark-mode.md](dark-mode.md)         | `src/themes/tasker`, `calendar.css`, `timeline.css`                 |
| 내보내기와 가져오기(앱 메뉴, 확인 창, 가져오기 전 사본, 깨진 파일)   | [export-import.md](export-import.md) | `useExportImport.tsx`, `src/main/index.ts`, `src/main/persistence`  |

## 아직 기능 파일이 없는 것

필요해지면 `.scratch/<버전>/human-review.md` "사람이 직접 확인할 것"과 해당 티켓을 보고 같은 모양으로 더한다.

- 캘린더의 "+n개 더보기" 팝오버, 완료 목록, 휴지통 비우기와 영구 삭제, 태그 지우기
- 메뉴 막대 아이콘, 창 닫기·Dock, 맥 저장·열기 창, OS 로그인 항목 등록: 사람이 설치본에서 확인한다([SKILL.md](../SKILL.md) "닿지 않는 것")
