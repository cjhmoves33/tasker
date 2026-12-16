const SIDEBAR_SHOWN = `!!document.querySelector('[aria-label="사이드바 폭 조절"]')?.checkVisibility()`;
const SIDEBAR_HIDDEN = `!(${SIDEBAR_SHOWN})`;
const DETAIL_OPEN = '[...document.querySelectorAll("textarea")].some((i) => i.labels?.[0]?.innerText === "할 일 제목")';
const SIDEBAR_WIDTH = `document.querySelector('[aria-label="사이드바 폭 조절"]')?.getAttribute("aria-valuenow")`;
const COUNT_SCRIPTED_MOTIONS =
  "eval:((animate) => { window.motions = 0; Element.prototype.animate = function (...args) { window.motions++; return animate.apply(this, args); }; })(Element.prototype.animate)";

export default {
  title: "사이드바와 창 폭(좁은 창에서 숨기기, 넓어지면 다시 보이기, 끌 수 있는 폭), ⌘L로 목록에 포커스",
  code: ["src/renderer/src/app/usePanels.ts", "src/renderer/src/app/panelLayout.ts", "src/renderer/src/app/App.tsx"],
  scenarios: [
    {
      name: "narrow-detail",
      title: "좁은 창에서 상세 패널을 열면 사이드바를 숨기고, 넓어지면 치던 글자까지 그대로 다시 보인다",
      steps: [
        "viewport:960,600",
        `check:${SIDEBAR_SHOWN}`,
        "click-label:리스트 추가",
        "type:치던 이름",
        "shot:좁은창",
        "click-text:스탠드업",
        `wait-for:${SIDEBAR_HIDDEN}`,
        `check:${DETAIL_OPEN}`,
        "shot:상세열림",
        "viewport:1320,828",
        `wait-for:${SIDEBAR_SHOWN}`,
        `check:${DETAIL_OPEN}`,
        `check:document.querySelector('[placeholder^="새 리스트 이름"]').value === "치던 이름"`,
        "shot:넓힌뒤",
      ],
    },
    {
      name: "narrow-close",
      title: "좁은 창에서 상세 패널을 닫으면 숨었던 사이드바가 돌아온다",
      steps: [
        "viewport:960,600",
        "click-text:스탠드업",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "click-label:상세 패널 닫기 (Esc)",
        `wait-for:${SIDEBAR_SHOWN}`,
        `check:!(${DETAIL_OPEN})`,
        "shot:닫은뒤",
      ],
    },
    {
      name: "no-motion",
      title: "창 폭이 바뀔 때 사이드바는 애니메이션 없이 바로 사라지고 나타난다",
      steps: [
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN}`,
        "wait:600",
        COUNT_SCRIPTED_MOTIONS,
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "check:window.motions === 0",
        "viewport:1320,828",
        `wait-for:${SIDEBAR_SHOWN}`,
        "check:window.motions === 0",
      ],
    },
    {
      name: "wide-detail",
      title: "넓은 창에서는 상세 패널을 열어도 사이드바를 둔다",
      steps: ["click-text:스탠드업", "wait:300", `check:${SIDEBAR_SHOWN}`, `check:${DETAIL_OPEN}`, "shot:상세열림"],
    },
    {
      name: "width-memory",
      title: "좁아서 숨었다 다시 보인 사이드바는 끌어서 바꾼 폭을 기억한다",
      steps: [
        `check:${SIDEBAR_WIDTH} === "272"`,
        'hover:[aria-label="사이드바 폭 조절"]',
        "drag:60,0",
        `check:${SIDEBAR_WIDTH} === "332"`,
        "click-text:스탠드업",
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "viewport:1320,828",
        `wait-for:${SIDEBAR_SHOWN}`,
        `check:${SIDEBAR_WIDTH} === "332"`,
        "shot:다시보인뒤",
      ],
    },
    {
      name: "drag-limit",
      title: "좁은 창에서 사이드바를 끝까지 넓혀도 남은 자리에서 멈추고 사라지지 않는다",
      steps: [
        "viewport:1150,700",
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN}`,
        'hover:[aria-label="사이드바 폭 조절"]',
        "drag:200,0",
        "wait:600",
        `check:${SIDEBAR_SHOWN}`,
        `check:${SIDEBAR_WIDTH} === "294"`,
        "shot:끝까지넓힌뒤",
      ],
    },
    {
      name: "focus-list",
      title: "⌘L은 입력칸 밖에서만 체크리스트 첫 줄로 키보드 포커스를 옮긴다",
      steps: [
        '--state={"view":"calendar"}',
        "see:2026년 12월",
        "key:Meta+KeyL",
        'wait-for:document.activeElement?.closest("li")?.innerText.includes("주문 목록 필터 QA") && document.activeElement.matches(":focus-visible")',
        'check:[...document.querySelectorAll("h3")].some((h) => h.textContent === "오늘")',
        "shot:포커스",
        "click-label:할 일 추가",
        "key:Meta+KeyL",
        "wait:300",
        'check:document.activeElement?.placeholder?.startsWith("할 일 추가")',
      ],
    },
  ],
};
