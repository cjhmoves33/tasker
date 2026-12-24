const LOGIN_SWITCH_ON =
  '[...document.querySelectorAll("input")].find((i) => [...i.labels].some((l) => l.innerText.trim() === "맥 켤 때 자동 실행"))?.checked';
const DAY_OFF_REFUSED = `document.querySelector('input[placeholder="날짜 고르기"]').matches('[aria-invalid="true"]')`;
// 숨긴 실행은 시스템 설정을 열지 않고 이 줄만 남긴다. 드라이버가 앱의 출력을 run.log에 모은다
const LOGGED_SETTINGS_OPEN =
  'main:((fs, log) => new Promise((done) => { let tries = 0; const timer = setInterval(() => { const found = fs.readFileSync(log, "utf8").includes("[login-items-settings]"); if (found || ++tries === 30) { clearInterval(timer); done(found); } }, 100); }))(require("node:fs"), require("node:path").join(process.env.TASKER_DATA_DIR, "../run.log"))';

export default {
  title: "설정(쉬는 날 더하기·빼기와 ⌘Z, 자동 실행 켜기·승인 필요·바깥에서 바뀜)",
  code: [
    "src/renderer/src/views/SettingsDialog.tsx",
    "src/renderer/src/app/loginItem.ts",
    "src/renderer/src/app/useAfterPress.ts",
    "src/main/loginItem.ts",
    "src/shared/domain/apply.ts",
    "src/shared/domain/daysOff.ts",
  ],
  scenarios: [
    {
      name: "day-off-add",
      title: "쉬는 날을 더하고 대화상자 안에서 ⌘Z",
      steps: [
        "click-label:설정 (⌘,)",
        'check:getComputedStyle(document.querySelector(".astryx-dialog-header h2")).fontSize === "17px"',
        'check:(([h, b]) => Math.abs(h.top + h.bottom - b.top - b.bottom) <= 2)(["h2", "button"].map((e) => document.querySelector(`dialog[open] .astryx-dialog-header ${e}`).getBoundingClientRect()))',
        "click-label:쉬는 날로 더할 날짜",
        "type:2026-12-24",
        "click-text:더하기",
        'data:d.daysOff.added.includes("2026-12-24")',
        "hover-text:12월 24일 (목)",
        "shot:더한뒤",
        "key:Meta+KeyZ",
        "data:d.daysOff.added.length === 0",
        "not-see:12월 24일 (목)",
        "shot:되돌린뒤",
      ],
    },
    {
      name: "day-off-error-keeps-add-in-place",
      title: "쉬는 날 더하기가 거부된 뒤 날짜를 쓰고 바로 [더하기]를 누르면 한 번에 더해진다",
      fixes: ["#160"],
      steps: [
        "click-label:설정 (⌘,)",
        "click-text:더하기",
        "see:더할 날짜를 골라 주세요.",
        `check:${DAY_OFF_REFUSED}`,
        "shot:거부",
        "click-label:쉬는 날로 더할 날짜",
        "wait:400",
        "type:12/24",
        "click-text:더하기",
        'data:d.daysOff.added.join() === "2026-12-24"',
        `wait-for:!${DAY_OFF_REFUSED}`,
        "see:12월 24일 (목)",
        "shot:더한뒤",
      ],
    },
    {
      name: "day-off-remove",
      title: "공휴일을 쉬는 날에서 빼기",
      steps: [
        "click-label:설정 (⌘,)",
        "click-label:쉬는 날에서 빼기",
        'data:d.daysOff.removed.includes("2026-01-01")',
        "see:쉬는 날에서 뺌",
        "see:다시 쉬는 날로",
        "shot:뺀뒤",
      ],
    },
    {
      name: "login-enabled",
      title: "자동 실행 켜기",
      steps: [
        "--login-item=enabled",
        "click-label:설정 (⌘,)",
        "click-label:맥 켤 때 자동 실행",
        `wait-for:${LOGIN_SWITCH_ON}`,
        "shot:켠뒤",
      ],
    },
    {
      name: "login-approval",
      title: "자동 실행에 macOS 승인이 필요하면 꺼진 채 안내와 로그인 항목 설정 열기",
      steps: [
        "--login-item=requires-approval",
        "click-label:설정 (⌘,)",
        "click-label:맥 켤 때 자동 실행",
        "see:macOS의 승인이 필요합니다",
        `check:!${LOGIN_SWITCH_ON}`,
        "click-text:로그인 항목 설정 열기",
        LOGGED_SETTINGS_OPEN,
        "shot:승인필요",
      ],
      look: "승인필요.png: 안내가 노란색이다",
    },
    {
      name: "login-outside",
      title: "설정을 연 채 바깥(시스템 설정)에서 자동 실행이 바뀌면 창에 포커스가 올 때 반영된다",
      steps: [
        "click-label:설정 (⌘,)",
        'wait-for:!!document.querySelector("dialog[open]")',
        "wait:500",
        `check:!${LOGIN_SWITCH_ON}`,
        'main:taskerDev.loginItem.set(true) === "enabled"',
        'eval:window.dispatchEvent(new Event("focus"))',
        `wait-for:${LOGIN_SWITCH_ON}`,
        "wait:300",
        "shot:바깥에서켠뒤",
        'main:taskerDev.loginItem.set(false) === "not-registered"',
        'eval:window.dispatchEvent(new Event("focus"))',
        `wait-for:!${LOGIN_SWITCH_ON}`,
        "not-see:못했습니다",
        "shot:바깥에서끈뒤",
      ],
    },
  ],
};
