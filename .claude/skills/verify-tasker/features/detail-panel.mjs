// 다른 입력칸을 누르면 ⌘Z가 앱 데이터 대신 그 칸의 글자 입력을 실행 취소한다
const CLICK_EMPTY_SPOT = "click-at:700,760";
const inputValue = (label) =>
  `[...document.querySelectorAll("input")].find((i) => i.labels?.[0]?.innerText === "${label}")?.value`;

// 업무만 휴지통에 있고 그 할 일은 밖에 있는 백업. 가져오기 검사는 할 일이 가리키는 업무가 있는지만 보므로 받아들이고,
// 그 업무의 할 일("스탠드업")을 고치면 task.update가 not-found로 거부한다
const IMPORT_TRASHED_PROJECT = [
  "--file-dialog=backup.json",
  'main:((fs, path) => { const d = JSON.parse(fs.readFileSync(path.join(process.env.TASKER_DATA_DIR, "data.json"), "utf8")); d.projects.find((p) => p.name === "결제 페이지 리뉴얼").deletedAt = "2026-12-12T09:00:00"; fs.writeFileSync(process.env.TASKER_FILE_DIALOG, JSON.stringify(d)); return true })(require("node:fs"), require("node:path"))',
  "menu:가져오기…",
  "see:백업 파일의 데이터로 바꿀까요?",
  "click-label:가져오기",
  "see:가져왔습니다",
];

export default {
  title:
    "상세 패널(시각을 고치고 ⌘Z 한 번, 반복 할 일의 메모 체크 상자, 고치다 다른 할 일 누르기, 거부된 메모·우선순위)",
  code: ["src/renderer/src/views/DetailPanel.tsx", "src/shared/domain/apply.ts", "src/shared/domain/queries.ts"],
  scenarios: [
    {
      name: "time-undo",
      title: "글자마다 친 시각을 ⌘Z 한 번에 처음으로",
      fixes: ["40c3ced"],
      steps: [
        "click-text:스탠드업",
        "click-label:시각",
        "key:Meta+KeyA",
        "type:1",
        "type:0",
        "type::",
        "type:0",
        "type:0",
        CLICK_EMPTY_SPOT,
        'data:d.tasks.find((t) => t.title === "스탠드업").time === "10:00"',
        `check:${inputValue("시각")} === "10:00"`,
        "see:12월 9일 (수) · 10:00 · 결제 페이지 리뉴얼",
        "shot:고친뒤",
        "key:Meta+KeyZ",
        'data:d.tasks.find((t) => t.title === "스탠드업").time === "09:30"',
        `check:${inputValue("시각")} === "09:30"`,
        "see:12월 9일 (수) · 09:30 · 결제 페이지 리뉴얼",
        "shot:되돌린뒤",
      ],
    },
    {
      name: "recurring-memo",
      title: "반복 할 일을 끝내면 다음 할 일의 메모 체크 상자는 빈다",
      steps: [
        "click-text:주간 보고 작성",
        "click-label:메모",
        "type:- [x] 초안 보내기",
        CLICK_EMPTY_SPOT,
        'data:d.tasks.find((t) => t.title === "주간 보고 작성").memo === "- [x] 초안 보내기"',
        "click-label:주간 보고 작성 완료",
        'data:(ts => ts.length === 2 && ts.some((t) => t.completedAt && t.memo === "- [x] 초안 보내기") && ts.some((t) => !t.completedAt && t.scheduled === "2026-12-17" && t.memo === "- [ ] 초안 보내기"))(d.tasks.filter((t) => t.title === "주간 보고 작성"))',
        "shot:완료뒤",
      ],
    },
    {
      name: "edit-then-switch",
      title: "고치다가(Enter 없이) 다른 할 일을 누르면 고친 것은 앞의 할 일에, 패널은 새 할 일의 값",
      steps: [
        "click-text:스탠드업",
        "click-label:할 일 이름",
        "key:Meta+KeyA",
        "type:데일리 스탠드업",
        "click-label:시각",
        "key:Meta+KeyA",
        "type:1",
        "type:0",
        "type::",
        "type:0",
        "type:0",
        `check:${inputValue("할 일 이름")} === "데일리 스탠드업" && ${inputValue("시각")} === "10:00"`,
        "shot:고치는중",
        "click-text:리뷰 회의",
        'data:d.tasks.find((t) => t.title === "데일리 스탠드업")?.time === "10:00" && d.tasks.find((t) => t.title === "리뷰 회의").time === "16:00"',
        `check:${inputValue("할 일 이름")} === "리뷰 회의" && ${inputValue("시각")} === "16:00"`,
        "see:데일리 스탠드업",
        "see:12월 9일 (수) · 10:00 · 결제 페이지 리뉴얼",
        "shot:바꾼뒤",
      ],
    },
    {
      name: "memo-rejected",
      title: "거부된 메모 고치기는 되돌리고 알린다",
      fixes: ["#31"],
      steps: [
        ...IMPORT_TRASHED_PROJECT,
        "click-text:스탠드업",
        "click-label:메모",
        "type:회의록 링크",
        CLICK_EMPTY_SPOT,
        "see:이미 삭제되어 찾을 수 없습니다. 원래대로 돌렸습니다.",
        'check:[...document.querySelectorAll("textarea")].find((t) => t.labels?.[0]?.textContent === "메모")?.value === ""',
        'data:d.tasks.find((t) => t.title === "스탠드업").memo === ""',
        "shot:거부뒤",
      ],
    },
    {
      name: "priority-rejected",
      title: "거부된 우선순위 고르기는 칸 아래에 보인다",
      fixes: ["#35"],
      steps: [
        ...IMPORT_TRASHED_PROJECT,
        "click-text:스탠드업",
        'click:[aria-label="우선순위"] [role=radio]',
        // 같은 문구가 반복 칸 설명에도 있어 우선순위 칸 뒤의 것을 찾는다
        `wait-for:[...document.querySelectorAll("*")].some((e) => e.childElementCount === 0 && e.textContent === "이미 삭제되어 찾을 수 없습니다." && document.querySelector('[aria-label="우선순위"]').compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)`,
        `check:document.querySelector('[aria-label="우선순위"] [aria-checked=true]')?.textContent === "없음"`,
        'data:d.tasks.find((t) => t.title === "스탠드업").priority === "none"',
        "shot:거부뒤",
      ],
      look: "거부뒤.png: 우선순위 칸 아래 문구가 오류 색이다",
    },
  ],
};
