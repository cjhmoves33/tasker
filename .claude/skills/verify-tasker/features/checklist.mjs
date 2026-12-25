const row = (name) => `[...document.querySelectorAll("li")].find((l) => l.innerText.startsWith("${name}"))`;
const HEADER_LINES = `[...document.querySelectorAll(".astryx-layout-header")].filter((h) => h.checkVisibility()).map((h) => Math.round(h.getBoundingClientRect().bottom))`;
const HEADER_LINES_MEET = `check:((lines) => lines.length === 2 && lines[0] === lines[1])(${HEADER_LINES})`;
const DETAIL_HEADER = `document.querySelector('[aria-label="상세"] .astryx-layout-header')`;
const chipsOf = (name) =>
  `[...${row(name)}.querySelectorAll(".astryx-token")].filter((c) => c.checkVisibility({ visibilityProperty: true }))`;
const chipsAre = (name, ...texts) => `wait-for:${chipsOf(name)}.map((c) => c.textContent).join() === "${texts.join()}"`;
const lineOf = (name, text) =>
  `[...${row(name)}.querySelectorAll("button span")].findLast((s) => s.textContent.startsWith("${text}"))`;
const shapeOf = (name, text) =>
  `((line, top) => { const { fontSize, color } = getComputedStyle(line); const box = line.getBoundingClientRect(); return [box.top - top, box.height, fontSize, color].join(); })(${lineOf(name, text)}, ${row(name)}.getBoundingClientRect().top)`;
const openedTask = (title) =>
  `wait-for:[...document.querySelectorAll("textarea")].some((t) => t.labels?.[0]?.innerText === "할 일 제목" && t.value === "${title}")`;
const press = (element) => [`hover-js:${element}`, "mouse-down", "mouse-up"];
const attachTag = (name) => [`type:${name}`, "wait:200", "key:Enter", `data:d.tags.some((t) => t.name === "${name}")`];

export default {
  title: "목록의 줄 모양(둥근 강조와 간격, 밀린 할 일의 날짜, 사이드바의 남은 기간, 태그 칩), 이어지는 머리글 선",
  code: [
    "src/renderer/src/views/ChecklistView.tsx",
    "src/renderer/src/views/DetailPanel.tsx",
    "src/renderer/src/views/rows.tsx",
    "src/renderer/src/views/Sidebar.tsx",
    "src/renderer/src/views/TagChips.tsx",
    "src/themes/tasker/taskerTheme.ts",
  ],
  scenarios: [
    {
      name: "row-shape",
      title:
        "고른 줄은 모서리가 둥글고 옆 줄과 떨어져 있다(Astryx List는 hasDividers를 켜면 모서리를 각지게 하고 간격을 없앤다)",
      steps: [
        "click-text:팀 모임",
        "wait:300",
        `check:parseFloat(getComputedStyle(${row("팀 모임")}).borderRadius) > 0`,
        `check:${row("리뷰 회의")}.getBoundingClientRect().top > ${row("팀 모임")}.getBoundingClientRect().bottom`,
        "hover-text:리뷰 회의",
        "wait:300",
        "shot:줄",
      ],
      look: "줄.png: 고른 줄과 마우스를 올린 줄이 모두 둥글고, 고른 줄이 한 단계 더 진하다",
    },
    {
      name: "next7-slipped",
      title: "다음 7일의 밀린 할 일은 묶음 제목이 이미 말한 '밀림'을 줄마다 되풀이하지 않고 날짜를 보인다",
      steps: [
        "click-text:다음 7일",
        "see:밀린 할 일 · 9",
        "see:12월 7일 (월) · 신입 사원 교육 준비",
        "not-see:밀림",
        "shot:다음7일",
      ],
    },
    {
      name: "next7-done-date",
      title:
        '오늘 완료한 하루짜리 할 일은 "오늘"과 "다음 7일"의 "완료 · n" 아래에서 날짜까지 똑같이 보이고, 날짜가 적힌 곳 아래에서는 줄에 날짜가 없다',
      fixes: ["#168"],
      steps: [
        "click-label:팀 모임 완료",
        'data:d.tasks.find((t) => t.title === "팀 모임").completedAt !== null',
        "see:완료 · 1",
        `check:${row("팀 모임")}.innerText.includes("12월 9일 (수) · 09:30 · 신년 워크숍 준비")`,
        "click-text:다음 7일",
        "see:12월 15일 (화) · 1",
        `check:${row("팀 모임")}.innerText.includes("12월 9일 (수) · 09:30 · 신년 워크숍 준비")`,
        `check:!${row("전화번호 확인하기")}.innerText.includes("12월 15일")`,
        `eval:${row("팀 모임")}.scrollIntoView({ block: "end" })`,
        "wait:300",
        "shot:다음7일",
      ],
    },
    {
      name: "sidebar-remaining",
      title: "사이드바의 업무는 D-n만 보이고(영업일까지 쓰면 업무 이름이 잘린다), 마우스를 올리면 영업일도 보인다",
      steps: [
        `check:!${row("연락처 점검")}.innerText.includes("영업일")`,
        `check:((name) => name.scrollWidth <= name.clientWidth)([...${row("2028 연간 계획")}.querySelectorAll("span")].find((s) => s.textContent === "2028 연간 계획"))`,
        "hover-text:D-3",
        'wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.checkVisibility() && t.innerText.includes("D-3 · 영업일 3"))',
        "shot:툴팁",
      ],
    },
    {
      name: "tag-chips",
      title:
        "할 일의 태그는 기간 줄 밑에(기간 줄이 없으면 제목 바로 밑에) 칩으로 보이고, 칩을 눌러도 상세 패널이 열린다. 태그가 없는 줄은 높이도 글도 그대로다",
      steps: [
        chipsAre("참석 인원 확인", "대기 중", "검토 요청"),
        `check:${lineOf("참석 인원 확인", "12월")}.textContent === "12월 10일 (목) · 14:00 · 신년 워크숍 준비"`,
        `check:${chipsOf("참석 인원 확인")}.every((c) => c.getBoundingClientRect().top >= ${lineOf("참석 인원 확인", "12월")}.getBoundingClientRect().bottom)`,
        `check:((row) => row.getBoundingClientRect().height === 56 && row.querySelector("button").innerText === "워크숍 장소 예약\\n12월 9일 (수) · 신년 워크숍 준비")(${row("워크숍 장소 예약")})`,
        `check:${shapeOf("참석 인원 확인", "12월")} === ${shapeOf("워크숍 장소 예약", "12월")}`,
        "shot:오늘",
        ...press(`${chipsOf("참석 인원 확인")}[0]`),
        openedTask("참석 인원 확인"),
        "click-text:신년 워크숍 준비",
        chipsAre("워크숍 자리 배치", "검토 요청"),
        `check:((title, chip) => chip.left === title.left && chip.top >= title.bottom && chip.top - title.bottom < 8)(${lineOf("워크숍 자리 배치", "워크숍 자리 배치")}.getBoundingClientRect(), ${chipsOf("워크숍 자리 배치")}[0].getBoundingClientRect())`,
        "wait:300",
        "shot:업무",
      ],
      look: "오늘.png·업무.png: 칩이 회색이고 상세 패널의 칩과 같은 크기다",
    },
    {
      name: "tag-overflow",
      title:
        "창이 좁으면 들어가지 않는 태그가 +n으로 줄고, 마우스를 올리면 그 이름이 보이며, 눌러도 상세 패널이 열린다. 넓히면 모두 보인다",
      steps: [
        "click-text:참석 인원 확인",
        'click:[aria-label="상세"] button[aria-label="태그 추가"]',
        ...attachTag("외부 협력"),
        ...attachTag("이번 주 안에"),
        ...attachTag("회의"),
        'data:d.tasks.find((t) => t.title === "참석 인원 확인").tagIds.length === 5',
        "click-label:상세 패널 닫기 (Esc)",
        chipsAre("참석 인원 확인", "대기 중", "검토 요청", "외부 협력", "이번 주 안에", "회의"),
        "shot:넓은창",
        "viewport:360,828",
        chipsAre("참석 인원 확인", "대기 중", "검토 요청", "외부 협력", "+2"),
        `check:((boxes, row) => boxes.every((b) => b.top === boxes[0].top && b.right <= row.right))(${chipsOf("참석 인원 확인")}.map((c) => c.getBoundingClientRect()), ${row("참석 인원 확인")}.querySelector("button").getBoundingClientRect())`,
        `check:${row("참석 인원 확인")}.querySelector("button").innerText.includes("이번 주 안에, 회의")`,
        "hover-text:+2",
        'wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.checkVisibility() && t.innerText === "이번 주 안에, 회의")',
        "wait:300",
        "shot:좁은창",
        "click-text:+2",
        openedTask("참석 인원 확인"),
        "viewport:1320,828",
        chipsAre("참석 인원 확인", "대기 중", "검토 요청", "외부 협력", "이번 주 안에", "회의"),
        "wait:300",
        "shot:다시넓힌창",
      ],
    },
    {
      name: "header-line",
      title:
        "할 일과 업무 상세 패널의 머리글은 한 줄이라 뷰의 머리글 선과 이어진다(할 일의 태그는 머리글을 두 줄로 만들어 하단 바로 옮겼다)",
      steps: [
        "click-text:참석 인원 확인",
        "wait:500",
        HEADER_LINES_MEET,
        "shot:할일",
        "click-text:신입 사원 교육 준비",
        "click-label:캘린더",
        "wait:500",
        HEADER_LINES_MEET,
        "shot:캘린더",
      ],
    },
    ...[1320, 972].map((width) => ({
      name: `header-line-scope-${width}`,
      title: `창 폭 ${width}에서 리스트나 업무를 누르면 체크리스트 뷰와 상세 패널의 머리글 선이 이어지고, 이름을 고치는 동안에도 빈 이름이 거부된 뒤에도 그대로다`,
      fixes: ["#139"],
      steps: [
        `viewport:${width},828`,
        ...[
          ["회사", "리스트"],
          ["신년 워크숍 준비", "업무"],
        ].flatMap(([name, what]) => [
          `click-text:${name}`,
          `wait-for:document.querySelector(".astryx-layout-header h3").textContent === "${name}"`,
          "wait:500",
          HEADER_LINES_MEET,
          `shot:${what}`,
          "click:h3 button",
          `wait-for:document.activeElement.matches(".astryx-layout-header input") && document.activeElement.labels[0].textContent === "${what} 이름"`,
          HEADER_LINES_MEET,
          `shot:${what}고치는중`,
          "key:Meta+KeyA",
          "key:Backspace",
          "key:Enter",
          "see:이름은 비워 둘 수 없습니다. 원래대로 돌렸습니다.",
          HEADER_LINES_MEET,
        ]),
      ],
    })),
    {
      name: "header-line-long-period",
      title:
        "기간이 길어도 상세 패널의 머리글은 한 줄이다. 남은 기간은 D-n만, 완료한 날은 '완료됨'만 남고, 마우스를 올리면 전체가 보인다",
      fixes: ["#139"],
      steps: [
        "viewport:972,828",
        "click-text:신년 워크숍 준비",
        'click:button[aria-label^="기간"]',
        "wait:600",
        "click-label:이전 달",
        "click-label:이전 달",
        'click::popover-open button[data-date="2026-10-10"]',
        "click-label:다음 달",
        "click-label:다음 달",
        'click::popover-open button[data-date="2026-12-28"]',
        "click-text:확인",
        `wait-for:${DETAIL_HEADER}.innerText.includes("10월 10일 ~ 12월 28일")`,
        ...[
          ["D-15", "D-15 · 영업일 10"],
          ["완료됨", "12월 13일 완료"],
        ].flatMap(([short, full], i) => [
          ...(i === 0 ? [] : ["click-label:업무 완료", "click-text:완료 처리"]),
          `wait-for:${DETAIL_HEADER}.innerText.trim().split("\\n").at(-1) === "${short}"`,
          "wait:500",
          HEADER_LINES_MEET,
          `hover-js:[...${DETAIL_HEADER}.querySelectorAll("span")].findLast((e) => e.textContent === "${short}")`,
          `wait-for:[...document.querySelectorAll("[role=tooltip]")].some((t) => t.checkVisibility() && t.innerText === "${full}")`,
          `shot:${short}`,
        ]),
      ],
    },
  ],
};
