import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

const KOREAN_LINE_BREAK = { wordBreak: "keep-all", overflowWrap: "break-word" };

// Dialog는 머리글이 닫기 단추 높이 맞춤(--_dialog-header-title-offset)도 같은 토큰으로 계산하므로 머리글에 둔다
const DIALOG_TITLE_AS_HEADING_3 = {
  "--text-heading-2-size": "var(--text-heading-3-size)",
  "--text-heading-2-leading": "var(--text-heading-3-leading)",
  "--text-heading-2-weight": "var(--text-heading-3-weight)",
};

const HEADING_SIZE_AS_BODY_SPACED_BY_LEVEL = {
  "--text-heading-1-size": "var(--text-heading-4-size)",
  "--text-heading-1-weight": "var(--text-heading-4-weight)",
  "--text-heading-1-leading": "2.2857",
  "--text-heading-2-size": "var(--text-heading-4-size)",
  "--text-heading-2-weight": "var(--text-heading-4-weight)",
  "--text-heading-2-leading": "1.8571",
  "--text-heading-3-size": "var(--text-heading-4-size)",
  "--text-heading-3-weight": "var(--text-heading-4-weight)",
  "--text-heading-3-leading": "var(--text-heading-4-leading)",
};

const FAINTER_THAN_SECONDARY = "color-mix(in srgb, var(--color-text-secondary) 60%, transparent)";

const INSIDE_COMPONENT_AS_PSEUDO_KEY = ":is(*) ";

const emptyHeadingShows = (level: 1 | 2 | 3) => ({
  [`${INSIDE_COMPONENT_AS_PSEUDO_KEY}h${level}:has(> br:only-child)::before`]: {
    content: `"제목 ${level}"`,
    position: "absolute",
    pointerEvents: "none",
    color: FAINTER_THAN_SECONDARY,
  },
});

const EMPTY_HEADING_SHOWS_LEVEL = { ...emptyHeadingShows(1), ...emptyHeadingShows(2), ...emptyHeadingShows(3) };

const TITLE_TEXT = {
  "--text-body-size": "var(--text-heading-3-size)",
  "--text-body-leading": "var(--text-heading-3-leading)",
  fontWeight: "var(--text-heading-3-weight)",
};

const DONE_TITLE = { "--color-text-primary": "var(--color-text-secondary)" };

const GROWING_TEXT = { fieldSizing: "content", resize: "none" };

const SELECTED_ONE_STEP_ABOVE_HOVER = { "--color-accent-muted": "var(--color-overlay-pressed)" };

const WRITE_ON_PANEL = {
  borderWidth: "0",
  backgroundColor: "transparent",
  boxShadow: "none",
  marginInlineStart: "calc(-1 * var(--spacing-2))",
};

const SWITCH_OFF_TRACK_AT_3_TO_1 = { "--color-background-gray": "var(--color-border-control)" };

const SELECTED_SEGMENT_OUTLINED = { boxShadow: "inset 0 0 0 1px var(--color-border-control)" };

// 바깥에 그리면 목록이 줄의 좌우를 잘라 위아래 선만 남는다.
const FOCUS_RING_INSIDE_ROW = { outlineOffset: "calc(-1 * var(--focus-outline-width))" };

const CENTER_STAYS_UNDER_DETAIL = { ":is([data-under-detail])": { isolation: "isolate" } };

const DETAIL_FLOATS_WHILE_OVERLAPPING = {
  ":is([data-overlaps])": {
    position: "relative",
    transition: "box-shadow var(--duration-medium-min) var(--ease-move)",
  },
  ':is([data-overlaps="true"])': { boxShadow: "var(--shadow-high)" },
};

const TIP_BESIDE_ICON_BAR = ":is([data-icon-bar] *)";

const LETS_CLICKS_REACH_SIDEBAR = { pointerEvents: "none" };
const CENTERED_EVEN_AT_WINDOW_EDGE = { marginBlock: "0" };
const SHOWS_ARROW_OUTSIDE_BOX = { overflow: "visible", marginInlineStart: "var(--spacing-2)" };

const TOOLTIP_POINTS_AT_ICON_BAR = {
  [TIP_BESIDE_ICON_BAR]: {
    ...LETS_CLICKS_REACH_SIDEBAR,
    ...CENTERED_EVEN_AT_WINDOW_EDGE,
    ...SHOWS_ARROW_OUTSIDE_BOX,
  },
  [`${TIP_BESIDE_ICON_BAR}::before`]: {
    content: '""',
    position: "absolute",
    insetInlineEnd: "100%",
    insetBlockStart: "calc(50% - var(--spacing-1))",
    width: "var(--spacing-1)",
    height: "var(--spacing-2)",
    backgroundColor: "inherit",
    clipPath: "polygon(100% 0, 0 50%, 100% 100%)",
  },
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
    "layout-content": { base: CENTER_STAYS_UNDER_DETAIL },
    "layout-panel": { base: DETAIL_FLOATS_WHILE_OVERLAPPING },
    dialog: { base: KOREAN_LINE_BREAK },
    banner: { base: KOREAN_LINE_BREAK },
    toast: { base: KOREAN_LINE_BREAK },
    tooltip: { base: { ...KOREAN_LINE_BREAK, ...TOOLTIP_POINTS_AT_ICON_BAR } },
    switch: { base: SWITCH_OFF_TRACK_AT_3_TO_1 },
    "segmented-control-item": { selected: SELECTED_SEGMENT_OUTLINED },
    item: { base: FOCUS_RING_INSIDE_ROW, selected: SELECTED_ONE_STEP_ABOVE_HOVER },
    "text-area": { "size:lg": { ...WRITE_ON_PANEL, ...TITLE_TEXT }, readonly: DONE_TITLE },
    "text-area-control": { base: GROWING_TEXT },
    "rich-text-editor": {
      base: { ...WRITE_ON_PANEL, ...HEADING_SIZE_AS_BODY_SPACED_BY_LEVEL, ...EMPTY_HEADING_SHOWS_LEVEL },
    },
    "dialog-header": { base: DIALOG_TITLE_AS_HEADING_3 },
    "alert-dialog-title": { base: DIALOG_TITLE_AS_HEADING_3 },
  },
});
