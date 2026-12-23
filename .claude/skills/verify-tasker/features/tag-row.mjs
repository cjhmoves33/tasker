const MEETING_ROW_SHOWS_COUNT = '[...document.querySelectorAll("li")].some((l) => l.textContent === "회의3")';

export default {
  title: "사이드바 태그 줄의 개수와 메뉴(…)",
  code: ["src/renderer/src/views/Sidebar.tsx", "src/renderer/src/views/tagEditing.tsx"],
  scenarios: [
    {
      name: "hover-click-leave",
      title: "올리면 개수 대신 메뉴, 누른 뒤 포인터가 떠나면 다시 개수",
      fixes: ["71ce70f"],
      steps: [
        "hover-text:회의",
        `check:[...document.querySelectorAll('[aria-label$="태그 메뉴"]')].some((b) => b.getAttribute("aria-label").includes("회의"))`,
        `check:!${MEETING_ROW_SHOWS_COUNT}`,
        "shot:올림",
        "click-text:회의",
        "move-by:700,0",
        "wait:200",
        `check:!document.querySelector('[aria-label$="태그 메뉴"]')`,
        'check:[...document.querySelectorAll("h3")].some((h) => h.textContent === "#회의")',
        `check:${MEETING_ROW_SHOWS_COUNT}`,
        "shot:떠난뒤",
      ],
    },
    {
      name: "keyboard",
      title: "키보드 포커스가 닿은 줄에만 메뉴, 마우스로 누른 줄은 개수",
      steps: [
        "click-text:회의",
        "move-by:700,0",
        "key:Shift+Tab",
        "key:Tab",
        'check:document.activeElement?.getAttribute("aria-label")?.includes("대기 중") && document.activeElement.getAttribute("aria-label").endsWith("태그 메뉴")',
        'check:document.activeElement.matches(":focus-visible")',
        'wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.innerText.includes("대기 중") && t.innerText.endsWith("태그 메뉴"))',
        `check:![...document.querySelectorAll('[aria-label$="태그 메뉴"]')].some((b) => b.getAttribute("aria-label").includes("회의"))`,
        `check:${MEETING_ROW_SHOWS_COUNT}`,
        "shot:포커스",
      ],
    },
  ],
};
