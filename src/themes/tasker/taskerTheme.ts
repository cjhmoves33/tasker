import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

const KOREAN_LINE_BREAK = { wordBreak: "keep-all", overflowWrap: "break-word" };

// Dialog는 머리글이 닫기 단추 높이 맞춤(--_dialog-header-title-offset)도 같은 토큰으로 계산하므로 머리글에 둔다
const DIALOG_TITLE_AS_HEADING_3 = {
  "--text-heading-2-size": "var(--text-heading-3-size)",
  "--text-heading-2-leading": "var(--text-heading-3-leading)",
  "--text-heading-2-weight": "var(--text-heading-3-weight)",
};

const SWITCH_OFF_TRACK_AT_3_TO_1 = { "--color-background-gray": "var(--color-border-control)" };

const SELECTED_SEGMENT_OUTLINED = { boxShadow: "inset 0 0 0 1px var(--color-border-control)" };

// 바깥에 그리면 목록이 줄의 좌우를 잘라 위아래 선만 남는다.
const FOCUS_RING_INSIDE_ROW = { outlineOffset: "calc(-1 * var(--focus-outline-width))" };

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
    switch: { base: SWITCH_OFF_TRACK_AT_3_TO_1 },
    "segmented-control-item": { selected: SELECTED_SEGMENT_OUTLINED },
    item: { base: FOCUS_RING_INSIDE_ROW },
    "dialog-header": { base: DIALOG_TITLE_AS_HEADING_3 },
    "alert-dialog-title": { base: DIALOG_TITLE_AS_HEADING_3 },
  },
});
