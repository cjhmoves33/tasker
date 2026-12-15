---
status: accepted
date: 2026-12-11
---

# 타임라인 뷰는 FullCalendar 없이 직접 그린다

캘린더 뷰는 FullCalendar로 그리지만, 타임라인 뷰는 FullCalendar를 쓰지 않고 Astryx 칸과 토큰으로 직접 그린다. FullCalendar의 타임라인은 Premium 범위다. 무료로 고를 수 있는 라이선스(CC BY-NC-ND 비상업, AGPLv3)는 혼자 쓰는 업무용 로컬 앱에 맞지 않는다. 상용 라이선스는 480달러부터이고, 로컬 Electron 앱이 약관에 드는지도 판매처에 물어야 한다. 반면 업무는 날짜 단위(시작일·마감)이고 많아야 수십 개라서 직접 그려도 단순하다([조사](https://github.com/cjhmoves33/tasker/blob/bd9f357/docs/research/project-timeline.md)).

## Considered Options

- **FullCalendar Premium 상용**: 캘린더 뷰와 같은 제품이라 모양과 끌기가 같다. 돈이 들고 약관 확인이 필요하다. 키가 없으면 화면에 경고 띠가 뜬다.
- **무료 간트 패키지**(frappe-gantt, SVAR React Gantt, vis-timeline, DHTMLX Gantt Community): 겉모습이 Astryx 화면과 다르다. 리스트별 묶음이나 오늘 선이 무료판에서 빠진 것이 많다.
- **이미 설치된 MIT daygrid로 흉내 내기**: 업무가 한 줄씩 놓이지 않고 빈자리에 포개진다. 가로 스크롤은 Premium이 있어야 한다(실측).

## Consequences

- 끌기(옮기기, 양쪽 끝 조절)는 직접 만들거나 헤드리스 MIT 도구(dnd-timeline)를 빌린다. 캘린더 뷰의 끌기와 화면 코드가 따로이므로, 같은 규칙(완료한 업무는 못 끎, 규칙에 어긋나면 원래 자리로, 실행 취소)은 도메인 명령 쪽에서 맞춘다.
