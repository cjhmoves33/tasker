const sidebarRows = (...rows) =>
  `check:${JSON.stringify(rows)}.every((row) => [...document.querySelectorAll("li")].some((l) => l.textContent === row))`;
const inOrder = (...texts) =>
  `check:(t => ${JSON.stringify(texts)}.every((s, i, all) => i === 0 || t.indexOf(all[i - 1]) < t.indexOf(s)))(document.body.innerText)`;

export default {
  title: "완료 목록(할 일 체크·풀기, 태그 칩, 업무 완료 확인창·되돌리기)",
  code: [
    "src/renderer/src/views/ChecklistView.tsx",
    "src/renderer/src/views/rows.tsx",
    "src/renderer/src/views/TagChips.tsx",
    "src/renderer/src/views/common.tsx",
    "src/shared/domain/apply.ts",
    "src/shared/domain/queries.ts",
  ],
  scenarios: [
    {
      name: "task-check-uncheck",
      title: "할 일을 체크하면 완료 목록의 오늘 묶음 맨 위로, 풀면 진행 중으로",
      steps: [
        "click-label:리뷰 회의 완료",
        'data:d.tasks.find((t) => t.title === "리뷰 회의").completedAt?.startsWith("2026-12-13")',
        sidebarRows("오늘8", "기본함2", "회의2"),
        "click-text:완료 목록",
        "see:12월 13일 (일) 완료 · 1",
        inOrder("12월 13일 (일) 완료", "리뷰 회의", "12월 9일 (수) 완료", "12월 8일 (화) 완료"),
        `check:!document.querySelector('input[placeholder*="추가"]')`,
        "shot:체크뒤",
        "click-label:리뷰 회의 완료",
        'data:d.tasks.find((t) => t.title === "리뷰 회의").completedAt === null',
        "not-see:리뷰 회의",
        sidebarRows("오늘9", "기본함3", "회의3"),
        "shot:푼뒤",
      ],
      look: "체크뒤.png: 완료한 '리뷰 회의'에 줄이 그어져 있다",
    },
    {
      name: "tag-chips",
      title: "완료 목록의 할 일도 태그가 칩으로 보인다",
      steps: [
        "click-text:완료 목록",
        "see:워크숍 안내문 정리",
        `check:((row) => !row.innerText.includes("#") && [...row.querySelectorAll(".astryx-token")].filter((c) => c.checkVisibility({ visibilityProperty: true })).map((c) => c.textContent).join() === "회의")([...document.querySelectorAll("li")].find((l) => l.innerText.startsWith("워크숍 안내문 정리")))`,
        "shot:완료목록",
      ],
      look: "완료목록.png: '회의' 칩이 진행 중인 할 일의 칩과 같은 모양이다",
    },
    {
      name: "project-complete-reopen",
      title: "남은 할 일이 있는 업무를 확인창으로 완료하고, 완료 목록에서 업무만 되돌리기",
      steps: [
        "click-text:동호회",
        "click-label:연락처 점검 업무 완료",
        "see:남은 할 일 1개도 완료 처리할까요?",
        "wait:800",
        "shot:확인창",
        "click-text:완료 처리",
        'data:d.projects.find((p) => p.name === "연락처 점검").completedAt !== null && d.tasks.find((t) => t.title === "전화번호 확인하기").completedAt !== null',
        "not-see:연락처 점검",
        sidebarRows("동호회1"),
        "shot:완료뒤",
        "click-text:완료 목록",
        "see:연락처 점검",
        "see:전화번호 확인하기",
        inOrder("12월 13일 (일) 완료", "연락처 점검", "12월 9일 (수) 완료"),
        inOrder("12월 13일 (일) 완료", "전화번호 확인하기", "12월 9일 (수) 완료"),
        "shot:완료목록",
        "click-label:연락처 점검 업무 완료",
        'data:d.projects.find((p) => p.name === "연락처 점검").completedAt === null && d.tasks.find((t) => t.title === "전화번호 확인하기").completedAt !== null',
        `wait-for:[...document.querySelectorAll("li")].some((l) => l.innerText.startsWith("연락처 점검") && l.innerText.trim().endsWith("D-3"))`,
        "see:전화번호 확인하기",
        "shot:되돌린뒤",
      ],
    },
  ],
};
