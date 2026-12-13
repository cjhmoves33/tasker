import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

/**
 * 한국어 글은 어절 안에서 줄을 바꾸지 않는다("리스/트", "되돌리/려면" → 어절 사이에서만, 2026-12-11 v3 UI 점검 A3).
 * Chromium은 한글을 글자마다 끊을 수 있는 자리로 보므로 keep-all을 준다. 한 줄보다 긴 어절(띄어 쓰지 않은 긴 이름)은 넘칠 때만 끊는다(break-word).
 * 두 속성은 물려받으므로 글이 여러 줄로 흐르는 곳의 바깥 틀에 한 번씩 둔다: 화면(Layout), 대화상자, 배너(저장 실패 배너는 Layout 밖), 알림, 툴팁
 */
const KOREAN_LINE_BREAK = { wordBreak: "keep-all", overflowWrap: "break-word" };

/**
 * 대화상자 제목을 페이지 제목(Heading level 3, 17px)과 같은 크기로 둔다. Astryx 기본은 heading-2(20px)라 앱의 글자 크기 12·14·17 밖이다(#2 4번).
 * 두 대화상자의 제목은 h2라 heading-2 토큰을 읽으므로, 제목 둘레에서만 그 토큰을 heading-3 값으로 바꾼다.
 * Dialog는 머리글이 닫기 단추 높이 맞춤(--_dialog-header-title-offset)도 같은 토큰으로 계산하므로 머리글에 둔다
 */
const DIALOG_TITLE = {
  "--text-heading-2-size": "var(--text-heading-3-size)",
  "--text-heading-2-leading": "var(--text-heading-3-leading)",
  "--text-heading-2-weight": "var(--text-heading-3-weight)",
};

export const taskerTheme = defineTheme({
  name: "tasker",
  extends: neutralTheme,
  components: {
    text: {
      "color:error": { color: "var(--color-text-error)" },
      "color:warning": { color: "var(--color-text-warning)" },
      "color:success": { color: "var(--color-text-success)" },
    },
    layout: { base: KOREAN_LINE_BREAK },
    dialog: { base: KOREAN_LINE_BREAK },
    banner: { base: KOREAN_LINE_BREAK },
    toast: { base: KOREAN_LINE_BREAK },
    tooltip: { base: KOREAN_LINE_BREAK },
    // 켜기 칸(설정 "맥 켤 때 자동 실행")의 꺼진 트랙. neutral은 꺼진 트랙이 바탕과(라이트 1.48:1, 다크 1.94:1), 손잡이가 트랙과 같은 대비라
    // 켜기 칸 문서(npx astryx component Switch: 트랙은 바탕과, 손잡이는 트랙과 3:1 이상)에 못 미친다. 컨트롤 테두리 색(라이트 3.74, 다크 3.38:1)으로 칠한다.
    // neutral이 꺼진 트랙 색으로 넘기는 변수를 그대로 바꾼다(켜진 트랙은 강조 색 그대로, 2026-12-11 v3 UI 점검 A4)
    switch: { base: { "--color-background-gray": "var(--color-border-control)" } },
    // 세그먼트 선택 표시(우선순위, 메모 편집·보기). neutral은 선택 칸 배경이 트랙과 거의 같아(다크 1.06:1, 라이트 1.14:1)
    // 무엇이 골라졌는지 안 보인다. 선택 칸에 컨트롤 테두리 색(트랙과 3:1 이상)의 테두리를 안쪽으로 둘러 표시한다
    "segmented-control-item": {
      selected: { boxShadow: "inset 0 0 0 1px var(--color-border-control)" },
    },
    // 목록 줄(List·ListItem이 그리는 Item)의 키보드 포커스 고리를 줄 안쪽에 그린다(2026-12-11 UI 점검 D3).
    // 바깥에 그리면 목록이 줄의 좌우를 잘라 위아래 선 두 줄만 남아 구분선처럼 보인다. 고리 두께만큼 안으로 들인다
    item: {
      base: { outlineOffset: "calc(-1 * var(--focus-outline-width))" },
    },
    "dialog-header": { base: DIALOG_TITLE },
    "alert-dialog-title": { base: DIALOG_TITLE },
  },
});
