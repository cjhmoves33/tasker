# 다크 모드

앱은 macOS의 라이트·다크 설정을 따른다. 색은 Astryx 테마(`src/themes/tasker`)와 토큰으로 정하고, FullCalendar와 타임라인은 `calendar.css`·`timeline.css`가 토큰으로 덮는다. 새 화면이나 CSS가 토큰 대신 고정 색을 쓰면 다크 모드에 밝은 덩어리가 생긴다.

- 코드: `src/themes/tasker/taskerTheme.ts`, `src/renderer/src/views/calendar.css`, `timeline.css`
- `--theme=dark`는 개발 실행의 `TASKER_THEME`으로 시스템 설정과 상관없이 다크 모드로 켠다(`docs/design/modules.md` 5장)
- `bright-under:2`는 화면에서 밝은 픽셀(밝기 200 이상)이 2% 이하인지 본다. 2026-12-13에 잰 값은 다크 모드 0.2~0.5%, 같은 화면의 라이트 모드 44~98%다

## 시나리오 1: 주요 화면이 모두 어둡다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/dark-mode/screens --theme=dark \
  'check:matchMedia("(prefers-color-scheme: dark)").matches' \
  'click-text:스탠드업' 'bright-under:2' 'shot:체크리스트와상세' \
  'click-label:캘린더' 'see:2026년 12월' 'bright-under:2' 'shot:캘린더월' \
  'click-label:주' 'bright-under:2' 'shot:캘린더주' \
  'click-label:타임라인' 'see:접근성 점검' 'bright-under:2' 'shot:타임라인' \
  'click-label:설정 (⌘,)' 'see:쉬는 날' 'bright-under:2' 'shot:설정' \
  'key:Escape' 'key:Meta+KeyK' 'type:리뷰' 'see:리뷰 회의' 'bright-under:2' 'shot:검색'
```

보여야 할 것: 사진마다 바탕이 어둡고 글자가 밝다. 업무 막대, 체크 상자, 입력칸, 대화상자에 흰 바탕이 없다. 빨강(마감 초과, 오늘 선)과 리스트 색이 어두운 바탕에서도 읽힌다.

## 함정

- 숫자 검사는 흰 덩어리만 잡는다. 글자 대비가 낮은 것(어두운 바탕에 어두운 글자)은 잡지 못하므로 사진을 열어 본다.
- 설정을 Escape로 닫으면 포커스가 설정 단추로 돌아와 그 툴팁이 위의 검색 단추를 덮는다. 그래서 검색은 ⌘K로 연다.
- 라이트 모드에서 같은 시나리오를 돌리면 `bright-under:2`가 모두 실패한다. 검사가 실제로 실패할 수 있는지 볼 때 쓴다.
