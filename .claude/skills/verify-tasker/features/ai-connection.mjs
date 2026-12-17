const SWITCH =
  '[...document.querySelectorAll("input")].find((i) => [...i.labels].some((l) => l.innerText.trim() === "AI 연결"))';
const turnOn = ["click-label:설정 (⌘,)", "click-label:AI 연결", `wait-for:${SWITCH}?.checked`];
const turnOnAndClose = [...turnOn, "key:Escape", 'wait-for:!document.querySelector("dialog[open]")'];
const task = (title) => `d.tasks.find((t) => t.title === "${title}")`;
const project = (name) => `d.projects.find((p) => p.name === "${name}")`;
const NOTICE = '(document.querySelector("[data-toast-id]")?.innerText ?? "")';
// type:은 커서를 잃은 칸에도 글자를 넣으므로, 커서가 남아 있는지는 key:로 쳐서 본다
const keys = (letters) => [...letters].map((letter) => `key:Key${letter.toUpperCase()}`);
const inField = (text) => `check:document.activeElement.value === "${text}"`;
const ANSWERED_MEANS_SAVED = `main:(async () => {
  const { connect } = require("node:net");
  const { readFileSync } = require("node:fs");
  const { webContents } = require("electron").BrowserWindow.getAllWindows()[0];
  const dir = process.env.TASKER_DATA_DIR;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const add = (title) => new Promise((done) => {
    let text = "";
    const socket = connect({ path: dir + "/ai.sock", allowHalfOpen: true });
    socket.on("data", (chunk) => (text += chunk));
    socket.on("end", () => done(JSON.parse(text)));
    socket.end(JSON.stringify({ tool: "add_items", input: { tasks: [{ title }] } }));
  });
  for (const [i, ms] of [0, 0, 1, 1, 2, 3, 5].entries()) {
    webContents.reload();
    await wait(ms);
    const answer = await add("로드 중 " + i);
    await wait(700);
    const saved = JSON.parse(readFileSync(dir + "/data.json", "utf8"));
    if (answer.ok && !saved.tasks.some((t) => t.title === "로드 중 " + i)) return false;
  }
  return true;
})()`;

export default {
  title: "AI 연결(연결 프로그램으로 조회·추가·수정·완료·삭제, 알림과 실행 취소, 설정 스위치)",
  code: [
    "src/main/ai/askOrOpen.ts",
    "src/main/ai/connection.ts",
    "src/main/ai/connector.ts",
    "src/main/ai/launch.ts",
    "src/main/ai/socket.ts",
    "src/main/ai/switch.ts",
    "src/main/ai/tools.ts",
    "src/main/index.ts",
    "src/renderer/src/app/aiConnection.ts",
    "src/renderer/src/app/editedField.ts",
    "src/renderer/src/app/useAiConnection.tsx",
    "src/renderer/src/views/PeriodButton.tsx",
    "src/renderer/src/views/PeriodPicker.tsx",
    "src/renderer/src/views/ScheduleButton.tsx",
    "src/renderer/src/views/SettingsDialog.tsx",
    "src/shared/domain/ai.ts",
  ],
  scenarios: [
    {
      name: "switch",
      title: "처음에는 꺼져 있어 AI가 읽지 못하고, 켜면 연결하는 방법이 보이고, 끄면 다시 막힌다",
      steps: [
        "ai-refused:overview",
        'ai-said:last.includes("설정") && last.includes("AI 연결")',
        "click-label:설정 (⌘,)",
        `wait-for:${SWITCH}?.disabled === false`,
        `check:!${SWITCH}.checked`,
        "not-see:claude mcp add",
        "click-label:AI 연결",
        "see:claude mcp add --env ELECTRON_RUN_AS_NODE=1",
        "see:mcpServers",
        "wait:500",
        "shot:켠뒤",
        "ai:overview",
        'ai-said:last.today === "2026-12-13" && last.projects.length > 0',
        "click-label:AI 연결",
        'wait-for:!document.body.innerText.includes("claude mcp add")',
        `check:!${SWITCH}.checked`,
        "ai-refused:overview",
      ],
      look: "켠뒤.png: 명령과 JSON이 대화상자 폭 안에서 줄바꿈되고 복사 단추가 글자를 가리지 않는다",
    },
    {
      name: "add-undo",
      title: "업무와 할 일을 한 번에 추가하면 바로 보이고, 알림의 [실행 취소]가 모두 없앤다",
      steps: [
        ...turnOnAndClose,
        'ai:add_items { projects: [{ name: "가을 기획전", due: "2026-12-30", tasks: [{ title: "상품 고르기", start: "2026-12-13", due: "2026-12-13" }, { title: "배너 문구" }] }] }',
        "ai-said:last.changed.length === 3",
        "see:AI가 업무 1개, 할 일 2개 추가함",
        "see:상품 고르기",
        'data:d.tasks.filter((t) => t.projectId === d.projects.find((p) => p.name === "가을 기획전").id).length === 2',
        "shot:추가한뒤",
        "click-text:실행 취소",
        'data:!d.projects.some((p) => p.name === "가을 기획전") && !d.tasks.some((t) => t.title === "상품 고르기")',
        "not-see:상품 고르기",
      ],
      look: "추가한뒤.png: 알림이 오른쪽 아래에 있고 글자가 잘리지 않는다",
    },
    {
      name: "merge-notice",
      title: "AI가 쉬지 않고 이어서 바꿔도 알림 하나로 합쳐지고 [실행 취소]가 모두 돌린다",
      fixes: ["#65"],
      steps: [
        ...turnOnAndClose,
        "ai:overview",
        ...[1, 2, 3, 4, 5, 6].map(
          (n) => `ai:add_items { tasks: [{ title: "이어서 ${n}", start: "2026-12-13", due: "2026-12-13" }] }`,
        ),
        `ai:complete_items { items: [{ kind: "task", id: ${task("스탠드업")}.id }] }`,
        "wait:500",
        `check:${NOTICE}.includes("AI가 할 일 6개 추가함, 할 일 1개 완료함")`,
        "click-text:실행 취소",
        `data:!d.tasks.some((t) => t.title.startsWith("이어서")) && ${task("스탠드업")}.completedAt === null`,
        `wait-for:${NOTICE} === ""`,
      ],
    },
    {
      name: "undo-only-ai",
      title: "[실행 취소]는 AI가 바꾼 것만 돌린다. 그 사이 직접 한 일은 남고, 직접 고친 항목은 그대로 두었다고 알린다",
      fixes: ["#65"],
      steps: [
        ...turnOnAndClose,
        "click-text:스탠드업",
        "click:[data-own-undo] [contenteditable]",
        "wait:300",
        "type:쓰던 글",
        'wait-for:document.activeElement.innerText.includes("쓰던 글")',
        'ai:add_items { tasks: [{ title: "AI가 넣은 일", start: "2026-12-13", due: "2026-12-13" }, { title: "손댈 일", start: "2026-12-13", due: "2026-12-13" }] }',
        "type: 더",
        'wait-for:document.activeElement.innerText.includes("쓰던 글 더")',
        "click-text:손댈 일",
        "click-label:우선순위 없음",
        "wait:600",
        "click:[role=menuitemradio]",
        `data:${task("손댈 일")}.priority === "high"`,
        `check:${NOTICE}.includes("AI가 할 일 2개 추가함")`,
        "click-text:스탠드업",
        "click:[data-own-undo] [contenteditable]",
        "wait:300",
        "type:끝",
        "wait:200",
        "click-text:실행 취소",
        `data:!${task("AI가 넣은 일")} && !!${task("손댈 일")}`,
        `data:["쓰던 글 더", "끝"].every((text) => ${task("스탠드업")}.memo.includes(text))`,
        `wait-for:${NOTICE}.includes("직접 고친 것은 그대로 두었습니다: 손댈 일")`,
        "shot:남긴것알림",
      ],
      look: "남긴것알림.png: 알림 글이 잘리지 않는다",
    },
    {
      name: "undo-repeating",
      title:
        "AI가 완료한 반복 할 일에 메모를 쓰던 중 [실행 취소]를 누르면, 완료도 다음 할 일도 그대로 두어 반복이 끊기지 않는다",
      fixes: ["fe0e511"],
      steps: [
        ...turnOnAndClose,
        "click-text:주간 보고 작성",
        "click:[data-own-undo] [contenteditable]",
        "wait:300",
        "type:보고 결과",
        `ai:complete_items { items: [{ kind: "task", id: ${task("주간 보고 작성")}.id }] }`,
        'data:d.tasks.filter((t) => t.title === "주간 보고 작성").length === 2',
        ...keys("ok"),
        "wait:200",
        "click-text:실행 취소",
        `wait-for:${NOTICE}.includes("직접 고친 것은 그대로 두었습니다: 주간 보고 작성")`,
        `data:${task("주간 보고 작성")}.memo.includes("보고 결과ok")`,
        'data:d.tasks.some((t) => t.title === "주간 보고 작성" && t.recurrence && t.completedAt === null)',
      ],
    },
    {
      name: "memo-safe",
      title: "앱에서 쓰던 메모는 먼저 저장되고, 그 전에 읽은 AI는 다시 읽은 뒤에야 덧붙인다",
      steps: [
        ...turnOnAndClose,
        'ai:add_items { tasks: [{ title: "메모 시험", start: "2026-12-13", due: "2026-12-13", memo: "처음 메모" }] }',
        `data:!!${task("메모 시험")}`,
        'ai:find_items { text: "메모 시험" }',
        "click-text:메모 시험",
        "click:[data-own-undo] [contenteditable]",
        "wait:300",
        "type:앱에서 쓰던 글",
        'wait-for:document.activeElement.innerText.includes("앱에서 쓰던 글")',
        `data:${task("메모 시험")}.memo === "처음 메모"`,
        'ai-refused:update_items { tasks: [{ id: last.items[0].id, version: last.items[0].version, memo: { replace: "AI가 쓴 글" } }] }',
        'ai-said:last.includes("읽은 뒤 Tasker에서 바뀌었습니다")',
        `data:["처음 메모", "앱에서 쓰던 글"].every((text) => ${task("메모 시험")}.memo.includes(text))`,
        `ai:get_items { items: [{ kind: "task", id: ${task("메모 시험")}.id }] }`,
        'ai-said:last.items[0].memo.includes("앱에서 쓰던 글")',
        'ai:update_items { tasks: [{ id: last.items[0].id, version: last.items[0].version, memo: { append: "AI가 덧붙인 글" } }] }',
        `data:/앱에서 쓰던 글[^]*\\n\\nAI가 덧붙인 글$/.test(${task("메모 시험")}.memo)`,
        "see:AI가 덧붙인 글",
        "shot:덧붙인뒤",
      ],
    },
    {
      name: "keep-typing",
      title: "AI가 바꾸는 동안에도 쓰던 칸의 커서와 글이 그대로다. 쓰던 메모는 커서를 둔 채 먼저 저장된다",
      fixes: ["#65"],
      steps: [
        ...turnOnAndClose,
        "click-text:스탠드업",
        "click:[data-own-undo] [contenteditable]",
        "wait:300",
        "type:쓰던 글",
        'wait-for:document.activeElement.innerText.includes("쓰던 글")',
        'ai:add_items { tasks: [{ title: "AI가 넣은 일", start: "2026-12-13", due: "2026-12-13" }] }',
        `data:!!${task("AI가 넣은 일")} && ${task("스탠드업")}.memo.includes("쓰던 글")`,
        `ai:complete_items { items: [{ kind: "task", id: ${task("스탠드업")}.id }] }`,
        "wait:300",
        ...keys("ab"),
        'wait-for:document.activeElement.isContentEditable && document.activeElement.innerText.includes("쓰던 글ab")',
        "click-label:할 일 추가",
        ...keys("ab"),
        inField("ab"),
        `ai:complete_items { items: [{ kind: "task", id: ${task("스탠드업")}.id }], done: false }`,
        "wait:300",
        ...keys("cd"),
        inField("abcd"),
        "key:Enter",
        `data:!!${task("abcd")} && ${task("스탠드업")}.memo.includes("쓰던 글ab")`,
        "click-label:태그 추가",
        "wait:300",
        ...keys("te"),
        inField("te"),
        `ai:complete_items { items: [{ kind: "task", id: ${task("스탠드업")}.id }] }`,
        "wait:300",
        ...keys("am"),
        inField("team"),
      ],
    },
    {
      name: "date-window",
      title: "날짜 창을 열어 둔 사이 AI가 바꾼 날짜는, 시각만 고치고 [확인]을 눌러도 남는다",
      fixes: ["8f087be"],
      steps: [
        ...turnOnAndClose,
        'ai:add_items { tasks: [{ title: "옮길 일", start: "2026-12-13", due: "2026-12-13" }] }',
        `data:!!${task("옮길 일")}`,
        "click-text:옮길 일",
        "click-label:기간, 오늘, 12월 13일",
        "wait:500",
        'ai:find_items { text: "옮길 일" }',
        'ai:update_items { tasks: [{ id: last.items[0].id, version: last.items[0].version, start: "2026-12-18", due: "2026-12-18" }] }',
        `data:${task("옮길 일")}.start === "2026-12-18"`,
        "click-label:시각",
        "type:10:30",
        "click-text:확인",
        `data:${task("옮길 일")}.time === "10:30"`,
        `data:${task("옮길 일")}.start === "2026-12-18" && ${task("옮길 일")}.due === "2026-12-18"`,
      ],
    },
    {
      name: "period-window",
      title: "기간 창에서 시작일을 지운 사이 AI가 바꾼 마감은, [확인]을 눌러도 남는다",
      fixes: ["8f087be"],
      steps: [
        ...turnOnAndClose,
        "click-text:결제 페이지 리뉴얼",
        'click:button[aria-label^="기간"]',
        "wait:600",
        "click-text:시작일 지우기",
        `ai:get_items { items: [{ kind: "project", id: ${project("결제 페이지 리뉴얼")}.id }] }`,
        'ai:update_items { projects: [{ id: last.items[0].id, version: last.items[0].version, due: "2026-12-30" }] }',
        `data:${project("결제 페이지 리뉴얼")}.due === "2026-12-30"`,
        "click-text:확인",
        `data:${project("결제 페이지 리뉴얼")}.start === null`,
        `data:${project("결제 페이지 리뉴얼")}.due === "2026-12-30"`,
      ],
    },
    {
      name: "edit-delete",
      title: "고치고 삭제한 것이 화면에 바로 보이고, 하나라도 안 되면 아무것도 바뀌지 않는다",
      steps: [
        ...turnOnAndClose,
        'ai:find_items { text: "스탠드업" }',
        'ai:update_items { tasks: [{ id: last.items[0].id, version: last.items[0].version, title: "아침 회의", time: "10:30" }] }',
        "see:AI가 고침: 아침 회의",
        `data:${task("아침 회의")}.time === "10:30"`,
        `ai-refused:delete_items { items: [{ kind: "task", id: ${task("아침 회의")}.id }, { kind: "task", id: "없는 것" }] }`,
        'ai-said:last.includes("아무것도 바꾸지 않았습니다")',
        `data:${task("아침 회의")}.deletedAt === null`,
        'ai-refused:add_items { tasks: [{ title: "새 회의", projectId: "틀린 id" }] }',
        'ai-said:last.includes("가리킨 업무를 찾을 수 없습니다")',
        `ai:delete_items { items: [{ kind: "task", id: ${task("아침 회의")}.id }] }`,
        "see:AI가 삭제함: 아침 회의",
        `data:${task("아침 회의")}.deletedAt !== null`,
        "click-text:휴지통",
        "see:아침 회의",
      ],
    },
    {
      name: "blocked-navigation",
      title: "앱 밖으로 나가는 이동이 막힌 뒤에도 AI가 닿는다",
      fixes: ["8f087be"],
      steps: [
        ...turnOnAndClose,
        'eval:void (location.href = "https://example.com/")',
        "wait:500",
        "see:밀린 할 일",
        "ai:overview",
      ],
    },
    {
      name: "reload",
      title: "화면을 다시 로드한 뒤에도 AI가 닿는다",
      steps: [
        ...turnOnAndClose,
        "ai:overview",
        "eval:void setTimeout(() => location.reload(), 0)",
        "wait:500",
        'ai:add_items { tasks: [{ title: "다시 연 뒤 추가", start: "2026-12-13", due: "2026-12-13" }] }',
        `data:!!${task("다시 연 뒤 추가")}`,
        "see:다시 연 뒤 추가",
      ],
    },
    {
      name: "answered-saved",
      title: "화면을 다시 로드하는 순간에 추가해도, 추가했다고 답한 것은 저장돼 있다",
      fixes: ["#65"],
      steps: [...turnOnAndClose, ANSWERED_MEANS_SAVED],
    },
  ],
};
