# 기능 목록

바꾼 코드가 닿는 기능 파일을 고른다. 파일마다 사용자의 동작, 명령, 보여야 할 결과, 함정이 있다. 명령은 저장소 루트에서 `pnpm build` 뒤에 실행한다.

| 기능                                                                                                                          | 파일                                 | 닿는 코드                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 자연어 빠른 추가(한글 조합, 반복, 업무 마감, 날짜로 읽지 않기)                                                                | [quick-add.md](quick-add.md)         | `quickAddSentence.ts`, `quickAddEnter.ts`, `ChecklistView.tsx`                                    |
| 상세 패널(시각을 고치고 ⌘Z 한 번, 반복 할 일의 메모 체크 상자, 고치다 다른 할 일 누르기, 거부된 메모·우선순위)                | [detail-panel.md](detail-panel.md)   | `DetailPanel.tsx`, 도메인 `task.update`·`task.toggle`                                             |
| 사이드바와 창 폭(좁은 창에서 숨기기, 다시 연 사이드바, 숨기기 단추), ⌘L로 목록에 포커스                                       | [panels.md](panels.md)               | `usePanels.ts`, `panelLayout.ts`, `App.tsx`의 ⌘L                                                  |
| 사이드바 태그 줄의 개수와 메뉴(…)                                                                                             | [tag-row.md](tag-row.md)             | `Sidebar.tsx`                                                                                     |
| 타임라인(끌어서 옮기기·끝 늘이기·거부·⌘Z, 끌기 문턱, 툴팁, 스크롤해도 남는 이름 칸)                                           | [timeline.md](timeline.md)           | `TimelineView.tsx`, `timelineScale.ts`, 도메인 `timeline`·기간 규칙                               |
| 캘린더(끌어서 옮기기와 ⌘Z, 머리글로 보기·앞뒤 넘기기, 막대 툴팁, "+n개 더보기" → 일 뷰, 앞으로의 반복 일정, 마지막에 본 보기) | [calendar.md](calendar.md)           | `CalendarView.tsx`, `uiPrefs.ts`, 도메인 `calendar`·`task.move`·`project.move`                    |
| 설정(쉬는 날 더하기·빼기와 ⌘Z, 자동 실행 켜기·승인 필요·바깥에서 바뀜)                                                        | [settings.md](settings.md)           | `SettingsDialog.tsx`, `loginItem.ts`, 도메인 `dayOff.*`                                           |
| 완료 목록(할 일 체크·풀기, 업무 완료 확인창·되돌리기)                                                                         | [completed.md](completed.md)         | `ChecklistView.tsx`, `common.tsx`, 도메인 `task.toggle`·`project.*`                               |
| 휴지통과 검색(지우기, 복원, 영구 삭제·비우기 확인창, 찾아 열기)                                                               | [trash-search.md](trash-search.md)   | `useTrash.tsx`, `rows.tsx`, `SearchPalette.tsx`, 도메인 휴지통·검색                               |
| 리스트와 태그 만들기·이름 바꾸기, 태그 지우기                                                                                 | [lists-tags.md](lists-tags.md)       | `Sidebar.tsx`, `ChecklistView.tsx`, 도메인 `area.*`·`tag.*`                                       |
| 다크 모드(주요 화면에 밝은 덩어리가 없는지)                                                                                   | [dark-mode.md](dark-mode.md)         | `src/themes/tasker`, `calendar.css`, `timeline.css`                                               |
| 내보내기와 가져오기(앱 메뉴, 확인 창, 가져오기 전 사본과 다시 가져오기, 깨진 파일, 가져오는 동안 거부)                        | [export-import.md](export-import.md) | `useExportImport.tsx`, `useTasker.ts`의 `importData`, `src/main/index.ts`, `src/main/persistence` |
| 메뉴 막대 아이콘의 메뉴(체크와 ⌘Z, 빠른 추가, n개 더 보기, 자정)                                                              | [menu-bar.md](menu-bar.md)           | `menuBarIcon.ts`, `useMenuBar.ts`, 도메인 `menuBar`                                               |
| 창 닫기와 끄기(닫으면 숨기기, 다시 열기, 숨긴 채 설정, 끄기 전 저장)                                                          | [window.md](window.md)               | `src/main/index.ts`, `useTasker.ts`의 `beforeunload` 저장                                         |

## 기능 파일이 없는 것

새 기능은 해당 이슈의 완료 조건과 "사람이 설치본에서 확인할 것"을 보고 같은 모양으로 기능 파일을 더한다.

- macOS가 그리거나 하는 일(메뉴 막대 아이콘의 모양, 실제 Dock·Spotlight, 맥 저장·열기 창, OS 로그인 항목 등록, 실제 한글 입력기): 사람이 설치본에서 확인한다([SKILL.md](../SKILL.md) "닿지 않는 것")
