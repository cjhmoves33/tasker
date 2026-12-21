const teamMeetingCheckbox = (isChecked) =>
  `check:[...document.querySelectorAll("input")].some((i) => i.labels?.[0]?.innerText === "팀 모임 완료" && ${isChecked ? "" : "!"}i.checked)`;
const heading = (title) => `[...document.querySelectorAll("h3")].some((h) => h.textContent === "${title}")`;
const lastTaskRows = (...titles) =>
  `check:[...document.querySelectorAll("input")].map((i) => i.labels?.[0]?.innerText).filter((l) => l?.endsWith(" 완료")).slice(-${titles.length}).join() === "${titles.map((t) => `${t} 완료`).join()}"`;

export default {
  title: "메뉴 막대 아이콘의 메뉴(체크와 ⌘Z, 빠른 추가, n개 더 보기, 자정)",
  code: [
    "src/main/menuBarIcon.ts",
    "src/renderer/src/app/useMenuBar.ts",
    "src/main/index.ts",
    "src/shared/domain/queries.ts",
  ],
  scenarios: [
    {
      name: "check-undo",
      title: "메뉴에서 체크하고 창에서 ⌘Z",
      steps: [
        "see:밀린 할 일",
        "wait:300",
        'main:taskerDev.menuBar.title() === "9"',
        "menu-bar:팀 모임",
        'data:d.tasks.find((t) => t.title === "팀 모임").completedAt !== null',
        "wait:300",
        'main:taskerDev.menuBar.title() === "8" && !taskerDev.menuBar.menu().items.some((i) => i.label.endsWith(" 팀 모임"))',
        teamMeetingCheckbox(true),
        "see:밀린 할 일 · 8",
        "see:완료 · 1",
        "shot:체크뒤",
        "key:Meta+KeyZ",
        'data:d.tasks.find((t) => t.title === "팀 모임").completedAt === null',
        "wait:300",
        'main:taskerDev.menuBar.title() === "9" && taskerDev.menuBar.menu().items.some((i) => i.label === "09:30 팀 모임")',
        teamMeetingCheckbox(false),
        "see:밀린 할 일 · 9",
        "not-see:완료 · 1",
        "shot:되돌린뒤",
      ],
    },
    {
      name: "quick-add-more",
      title: '"빠른 추가…"는 다른 범위에서도 오늘 범위의 입력칸으로, 10개를 넘으면 "n개 더 보기"',
      steps: [
        "see:밀린 할 일",
        "click-text:완료 목록",
        "see:12월 9일 (수) 완료",
        "menu-bar:빠른 추가…",
        'wait-for:document.activeElement?.placeholder?.startsWith("할 일 추가")',
        `check:${heading("오늘")}`,
        "type:발표 준비",
        "key:Enter",
        "type:보고서 검토",
        "key:Enter",
        'data:["발표 준비", "보고서 검토"].every((title) => d.tasks.some((t) => t.title === title && t.start === "2026-12-13" && t.due === "2026-12-13"))',
        "wait:300",
        'main:taskerDev.menuBar.title() === "11" && taskerDev.menuBar.menu().items.some((i) => i.label === "1개 더 보기")',
        "click-text:완료 목록",
        `wait-for:${heading("완료 목록")}`,
        "menu-bar:1개 더 보기",
        `wait-for:${heading("오늘")}`,
        "see:발표 준비",
        "see:보고서 검토",
        lastTaskRows("발표 준비", "보고서 검토"),
        "shot:더보기뒤",
      ],
    },
    {
      name: "midnight",
      title: "자정이 지나면 메뉴와 숫자가 바뀐다",
      // 화면은 1분마다, 그리고 창에 포커스가 올 때 오늘을 다시 센다. 1분을 기다리지 않게 포커스를 보낸다
      // 자정까지 남은 10초가 wait-for의 10초 안에 들도록 그 앞 단계는 짧게 둔다
      steps: [
        "--today=2026-12-13T23:59:50",
        "see:밀린 할 일",
        "click-label:할 일 추가",
        "type:내일 발표 준비",
        "key:Enter",
        'data:d.tasks.some((t) => t.title === "발표 준비" && t.start === "2026-12-14" && t.due === "2026-12-14")',
        "wait:300",
        'main:taskerDev.menuBar.title() === "9" && !taskerDev.menuBar.menu().items.some((i) => i.label === "발표 준비")',
        "wait-for:new Date().getDate() === 14",
        'eval:window.dispatchEvent(new Event("focus"))',
        "wait:300",
        'main:taskerDev.menuBar.title() === "10" && taskerDev.menuBar.menu().items.some((i) => i.label === "발표 준비")',
      ],
    },
  ],
};
