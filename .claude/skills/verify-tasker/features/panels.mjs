const SIDEBAR_SHOWN = `!!document.querySelector('[aria-label="사이드바 숨기기"]')`;
const SIDEBAR_HIDDEN = `!!document.querySelector('[aria-label="사이드바 보이기"]')`;
const DETAIL_OPEN = '[...document.querySelectorAll("textarea")].some((i) => i.labels?.[0]?.innerText === "할 일 이름")';
const SIDEBAR_WIDTH = `document.querySelector('[aria-label="사이드바 폭 조절"]')?.getAttribute("aria-valuenow")`;

export default {
  title: "사이드바와 창 폭(좁은 창에서 숨기기, 다시 연 사이드바, 숨기기 단추), ⌘L로 목록에 포커스",
  code: ["src/renderer/src/app/usePanels.ts", "src/renderer/src/app/panelLayout.ts", "src/renderer/src/app/App.tsx"],
  scenarios: [
    {
      name: "narrow-detail",
      title: "좁은 창에서 상세 패널을 열면 사이드바를 숨기고, 다시 열면 그대로 둔다",
      steps: [
        "viewport:960,600",
        `check:${SIDEBAR_SHOWN}`,
        "shot:좁은창",
        "click-text:스탠드업",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "shot:상세열림",
        "click-label:사이드바 보이기",
        "wait:300",
        `check:${SIDEBAR_SHOWN}`,
        `check:${DETAIL_OPEN}`,
        "shot:다시연뒤",
      ],
    },
    {
      name: "wide-detail",
      title: "넓은 창에서는 상세 패널을 열어도 사이드바를 두고, 숨기기는 사이드바만 숨긴다",
      steps: [
        "click-text:스탠드업",
        "wait:300",
        `check:${SIDEBAR_SHOWN}`,
        `check:${DETAIL_OPEN}`,
        "shot:상세열림",
        "click-label:사이드바 숨기기",
        `wait-for:${SIDEBAR_HIDDEN}`,
        `check:${DETAIL_OPEN}`,
        "shot:숨긴뒤",
      ],
    },
    {
      name: "widen-forgets",
      title: "다시 넓어지면 좁을 때 다시 연 사이드바(isSidebarReopenedWhileNarrow)를 잊는다",
      steps: [
        "viewport:960,600",
        "click-text:스탠드업",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "click-label:사이드바 보이기",
        `wait-for:${SIDEBAR_SHOWN}`,
        "viewport:1320,828",
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        `check:${DETAIL_OPEN}`,
        "shot:다시좁힌뒤",
      ],
    },
    {
      name: "width-memory",
      title: "숨겼다 다시 보인 사이드바는 끌어서 바꾼 폭을 기억한다",
      steps: [
        `check:${SIDEBAR_WIDTH} === "272"`,
        'hover:[aria-label="사이드바 폭 조절"]',
        "drag:60,0",
        `check:${SIDEBAR_WIDTH} === "332"`,
        "click-label:사이드바 숨기기",
        "click-label:사이드바 보이기",
        `wait-for:${SIDEBAR_WIDTH} === "332"`,
        "shot:다시보인뒤",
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
