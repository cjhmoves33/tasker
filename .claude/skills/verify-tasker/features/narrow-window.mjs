const SIDEBAR_SHOWN = `!!document.querySelector('[aria-label="사이드바 숨기기"]')`;
const SIDEBAR_HIDDEN = `!!document.querySelector('[aria-label="사이드바 보이기"]')`;
const DETAIL_HANDLE = '[aria-label="상세 패널 폭 조절"]';
const DETAIL = `document.querySelector('[aria-label="상세"]')`;
const DETAIL_OPEN = `${DETAIL} !== null`;
const NO_DETAIL = `${DETAIL} === null`;
const detailWidth = (px) => `wait-for:Math.round(${DETAIL}?.getBoundingClientRect().width) === ${px}`;
const sidebarWidth = (px) =>
  `wait-for:Math.round(document.querySelector('[aria-label="범위"]')?.parentElement.getBoundingClientRect().width) === ${px}`;
const CENTER_COVERED = `!!document.querySelector('input[placeholder^="할 일 추가"]')?.closest("[inert]")`;
const OVERLAY_OPEN = `(document.querySelector("dialog[open]") !== null)`;
const ICON_BAR = '[aria-label="뷰 전환"]';
const ICON_BAR_BOX = `document.querySelector('${ICON_BAR}').getBoundingClientRect()`;
const NOTHING_MOVES = `wait-for:!document.getAnimations().some((a) => a.playState === "running")`;
const NOTHING_OVERFLOWS = `((page) => page.scrollWidth <= innerWidth && page.scrollHeight <= innerHeight && page.clientWidth === innerWidth)(document.documentElement)`;
const SIDEBAR_HANDLE = '[aria-label="사이드바 폭 조절"]';
const ADDING = `!!document.activeElement?.placeholder?.startsWith("할 일 추가")`;
const shadow = (isShown) => `wait-for:(getComputedStyle(${DETAIL}).boxShadow !== "none") === ${isShown}`;
const FOCUS_SEEN = `((el) => el !== document.body && (${DETAIL}.contains(el) || el.getBoundingClientRect().left < ${DETAIL}.getBoundingClientRect().left))(document.activeElement)`;
const openSidebar = ["click-label:사이드바 보이기", `wait-for:${OVERLAY_OPEN}`, NOTHING_MOVES];
const dragDetailBy = (dx) => [`hover:${DETAIL_HANDLE}`, `drag:${dx},0`];

export default {
  title: "창 폭마다의 배치(사이드바와 상세 패널의 폭, 겹치는 상세 패널, 겹쳐 여는 사이드바, 아래로 가는 아이콘 바)",
  code: [
    "src/renderer/src/app/usePanels.ts",
    "src/renderer/src/app/panelLayout.ts",
    "src/renderer/src/app/App.tsx",
    "src/renderer/src/views/TimelineView.tsx",
    "src/renderer/src/views/SettingsDialog.tsx",
  ],
  scenarios: [
    {
      name: "keeps-sidebar",
      title:
        "창을 좁히면 상세 패널과 사이드바가 최소 폭까지 줄고 사이드바는 640까지 남으며, 넓히면 고른 폭으로 돌아온다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        "viewport:960,600",
        detailWidth(332),
        sidebarWidth(200),
        "shot:960",
        "viewport:640,600",
        `check:${SIDEBAR_SHOWN}`,
        sidebarWidth(200),
        "viewport:639,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "viewport:1320,828",
        detailWidth(360),
        sidebarWidth(272),
      ],
    },
    ...[
      ["checklist", "체크리스트", 332],
      ["calendar", "캘린더", 332],
      ["timeline", "타임라인", 360],
    ].map(([view, label, fitted]) => ({
      name: `widen-detail-${view}`,
      title: `좁은 창의 ${label}에서도 상세 패널을 끌기와 방향키로 560까지 넓히고 다시 좁힐 수 있다`,
      fixes: ["#103", "02c9845"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        `click-label:${label}`,
        "viewport:960,600",
        detailWidth(fitted),
        ...dragDetailBy(-60),
        detailWidth(fitted + 60),
        ...dragDetailBy(-300),
        detailWidth(560),
        "check:getSelection().isCollapsed",
        "shot:끝까지넓힌뒤",
        ...dragDetailBy(40),
        detailWidth(520),
        `eval:document.querySelector('${DETAIL_HANDLE}').focus()`,
        "key:ArrowRight",
        detailWidth(510),
      ],
    })),
    {
      name: "widened-remembered",
      title: "좁은 창에서 넓힌 상세 패널은 다른 뷰에 다녀와도 그대로이고, 창을 넓히거나 패널을 닫으면 풀린다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        "viewport:960,600",
        detailWidth(332),
        ...dragDetailBy(-68),
        detailWidth(400),
        ...["캘린더", "타임라인", "체크리스트"].flatMap((label) => [
          `click-label:${label}`,
          "wait:200",
          detailWidth(400),
        ]),
        "viewport:1320,828",
        detailWidth(400),
        "viewport:960,600",
        detailWidth(332),
        ...dragDetailBy(-68),
        detailWidth(400),
        "click-label:상세 패널 닫기 (Esc)",
        `wait-for:${NO_DETAIL}`,
        "click-text:스탠드업",
        detailWidth(332),
      ],
    },
    {
      name: "overlap-shadow",
      title: "상세 패널이 중앙 뷰 위로 겹친 동안에만 그림자가 있고, 나란히 놓이거나 다 덮으면 없다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        shadow(false),
        "viewport:960,600",
        shadow(true),
        "viewport:799,600",
        shadow(false),
        "viewport:800,600",
        shadow(true),
        "shot:체크리스트",
        "click-label:캘린더",
        "see:2026년 12월",
        "shot:캘린더",
        "viewport:960,600",
        "click-label:타임라인",
        "see:완료한 할 일 보기",
        shadow(false),
        ...dragDetailBy(-300),
        shadow(true),
        "shot:타임라인",
      ],
      look: "세 사진 모두 상세 패널 왼쪽에 그림자가 있고, 목록의 글자·날짜 머리줄·막대가 그림자 위로 튀어나오지 않는다",
    },
    {
      name: "skip-covered",
      title: "Tab과 Shift+Tab은 겹친 상세 패널 밑에 가려진 단추를 건너뛴다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        "viewport:800,700",
        detailWidth(332),
        "click-label:할 일 추가",
        "type:시험",
        "key:Tab",
        `check:${FOCUS_SEEN} && document.activeElement.closest("li") !== null`,
        "key:Shift+Tab",
        `check:${FOCUS_SEEN} && document.activeElement.placeholder?.startsWith("할 일 추가")`,
        "click-label:캘린더",
        "see:2026년 12월",
        "click-label:월",
        ...Array.from({ length: 12 }, () => ["key:Tab", `check:${FOCUS_SEEN}`]).flat(),
      ],
    },
    {
      name: "shortcut-keeps-memo",
      title: "상세 패널이 다 덮은 창에서 메모를 쓰다 ⌘N을 눌러도 쓰던 메모가 저장된다",
      fixes: ["#103"],
      steps: [
        "viewport:756,700",
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN}`,
        "click-label:메모",
        "type:쓰던 메모",
        "key:Meta+KeyN",
        `wait-for:${NO_DETAIL} && ${ADDING}`,
        'data:d.tasks.find((t) => t.title === "스탠드업").memo.includes("쓰던 메모")',
      ],
    },
    {
      name: "overlay-then-shortcut",
      title: "사이드바를 겹쳐 연 채 ⌘N·⌘L·메뉴 막대의 빠른 추가를 쓰면 사이드바가 닫히고 포커스가 그 자리에 남는다",
      fixes: ["#103"],
      steps: [
        "viewport:600,700",
        ...[
          ["key:Meta+KeyN", ADDING],
          ["menu-bar:빠른 추가…", ADDING],
          ["key:Meta+KeyL", `document.activeElement?.closest("li")?.innerText.includes("주문 목록 필터 QA")`],
        ].flatMap(([shortcut, isFocused]) => [
          ...openSidebar,
          shortcut,
          `wait-for:!${OVERLAY_OPEN} && ${isFocused}`,
          "wait:500",
          `check:!${OVERLAY_OPEN} && ${isFocused}`,
        ]),
      ],
    },
    {
      name: "overlay-then-search",
      title: "사이드바를 겹쳐 연 채 검색에서 고르면 사이드바도 닫히고 고른 할 일의 상세 패널이 보인다",
      fixes: ["#103"],
      steps: [
        "viewport:600,700",
        ...openSidebar,
        "key:Meta+KeyK",
        'wait-for:document.activeElement?.placeholder?.includes("찾기")',
        "type:스탠드업",
        "see:할 일 · 결제 페이지 리뉴얼",
        "key:ArrowDown",
        "key:Enter",
        `wait-for:${DETAIL_OPEN} && !${OVERLAY_OPEN}`,
      ],
    },
    {
      name: "overlay-undo",
      title: "사이드바를 겹쳐 연 동안에도 ⌘Z로 실행 취소할 수 있다",
      fixes: ["#103"],
      steps: [
        "viewport:600,700",
        "click-label:할 일 추가",
        "type:지울 할 일",
        "key:Enter",
        'data:d.tasks.some((t) => t.title === "지울 할 일")',
        ...openSidebar,
        "key:Meta+KeyZ",
        'data:!d.tasks.some((t) => t.title === "지울 할 일")',
      ],
    },
    {
      name: "sidebar-restores",
      title: "좁은 창에서 최소 폭으로 줄어든 사이드바를 더 좁히려 해도 창을 넓히면 고른 폭으로 돌아온다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        ...[
          [`hover:${SIDEBAR_HANDLE}`, "drag:-60,0"],
          [`eval:document.querySelector('${SIDEBAR_HANDLE}').focus()`, "key:ArrowLeft"],
        ].flatMap((input) => [
          "viewport:960,600",
          sidebarWidth(200),
          ...input,
          sidebarWidth(200),
          "viewport:1320,828",
          sidebarWidth(272),
        ]),
      ],
    },
    {
      name: "no-scroll-while-toggling",
      title: "상세 패널이 다 덮은 창에서 사이드바를 접고 펴는 동안에도 창 전체에 스크롤이 생기지 않는다",
      fixes: ["#103"],
      steps: [
        "viewport:756,700",
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN}`,
        ...["사이드바 숨기기", "사이드바 보이기"].map(
          (label) => `check:(async () => {
            const widths = new Set();
            document.querySelector('[aria-label="${label}"]').click();
            for (const start = performance.now(); performance.now() - start < 400; )
              await new Promise((r) => requestAnimationFrame(() => r(widths.add(document.documentElement.scrollWidth))));
            return Math.max(...widths) <= innerWidth;
          })()`,
        ),
      ],
    },
    {
      name: "no-page-scroll",
      title: "어느 창 폭에서든, 상세 패널을 끝까지 넓혀도 창 전체에 스크롤이 생기지 않는다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        ...[1320, 1072, 972, 960, 800, 799, 756, 640, 639, 440, 439, 360].flatMap((width) => [
          `viewport:${width},700`,
          `wait-for:innerWidth === ${width} && ${NOTHING_OVERFLOWS}`,
        ]),
        "viewport:800,700",
        detailWidth(332),
        ...dragDetailBy(-300),
        `wait-for:${DETAIL}.getBoundingClientRect().width > 500 && ${NOTHING_OVERFLOWS}`,
      ],
    },
    {
      name: "detail-covers",
      title:
        "800보다 좁으면 상세 패널이 중앙 뷰를 다 덮고, 닫거나 다른 범위·뷰로 가거나 ⌘N을 누르면 목록이 보이며, 업무 이름을 누르면 그 업무의 상세 패널이 열린다",
      fixes: ["#103"],
      steps: [
        "viewport:756,600",
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN} && ${CENTER_COVERED}`,
        `check:${SIDEBAR_SHOWN}`,
        `check:!document.querySelector('${DETAIL_HANDLE}')`,
        "shot:덮은뒤",
        "click-label:상세 패널 닫기 (Esc)",
        `wait-for:document.activeElement.innerText.includes("스탠드업")`,
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN}`,
        "click-text:결제 페이지 리뉴얼",
        `wait-for:${NO_DETAIL}`,
        "see:진행률 1/6",
        "shot:업무를누른뒤",
        "click:h3 button",
        `wait-for:${DETAIL_OPEN}`,
        "click-label:캘린더",
        `wait-for:${NO_DETAIL}`,
        "see:2026년 12월",
        "click-text:스크린리더 테스트",
        `wait-for:${DETAIL_OPEN}`,
        "key:Meta+KeyN",
        `wait-for:${NO_DETAIL} && document.activeElement?.placeholder?.startsWith("할 일 추가")`,
      ],
    },
    {
      name: "sidebar-overlay",
      title: "640보다 좁으면 사이드바는 단추로 중앙 뷰 위에 열리고, 범위를 고르거나 바깥을 누르거나 창을 넓히면 닫힌다",
      fixes: ["#103"],
      steps: [
        "viewport:600,700",
        `wait-for:${SIDEBAR_HIDDEN}`,
        ...openSidebar,
        "shot:연뒤",
        "click-text:기본함",
        `wait-for:!${OVERLAY_OPEN}`,
        'check:[...document.querySelectorAll("h3")].some((h) => h.textContent === "기본함")',
        ...openSidebar,
        "click-at:560,400",
        `wait-for:!${OVERLAY_OPEN}`,
        ...openSidebar,
        "viewport:1320,828",
        `wait-for:!${OVERLAY_OPEN} && ${SIDEBAR_SHOWN}`,
        "viewport:600,700",
        `wait-for:${SIDEBAR_HIDDEN}`,
        `check:!${OVERLAY_OPEN}`,
      ],
    },
    {
      name: "calendar-filter-overlay",
      title: "좁은 창의 캘린더는 겹쳐 연 사이드바에서 리스트를 끄고 켜도 닫히지 않는다",
      fixes: ["#103"],
      steps: [
        '--state={"view":"calendar"}',
        "viewport:600,700",
        "see:관리자 주문 목록 개선",
        ...openSidebar,
        "click-label:샵바이",
        'wait-for:!document.body.innerText.includes("관리자 주문 목록 개선")',
        "shot:끈뒤",
        "click-label:샵바이",
        "see:관리자 주문 목록 개선",
        `check:${OVERLAY_OPEN}`,
      ],
    },
    {
      name: "icon-bar-bottom",
      title: "440보다 좁으면 아이콘 바가 같은 단추 그대로 아래로 가고, 가장 좁은 창(360)에서도 옆으로 넘치지 않는다",
      fixes: ["#103"],
      steps: [
        "viewport:440,700",
        `wait-for:${ICON_BAR_BOX}.width === 56`,
        "viewport:439,700",
        `wait-for:${ICON_BAR_BOX}.width === 439 && Math.round(${ICON_BAR_BOX}.bottom) === innerHeight`,
        `check:[...document.querySelectorAll('${ICON_BAR} button')].map((b) => b.getAttribute("aria-label")).join() === "체크리스트,캘린더,타임라인,검색 (⌘K),설정 (⌘,),사이드바 보이기"`,
        "viewport:360,700",
        ...["체크리스트", "캘린더", "타임라인"].flatMap((label) => [
          `click-label:${label}`,
          "wait:300",
          "check:document.documentElement.scrollWidth === 360",
          `shot:${label}`,
        ]),
        "click-label:설정 (⌘,)",
        "see:쉬는 날로 더할 날짜",
        NOTHING_MOVES,
        `check:((s) => s.length > 0 && s.every((e) => e.scrollWidth <= e.clientWidth + 1))([...document.querySelectorAll("dialog[open] *")].filter((e) => getComputedStyle(e).overflowX === "auto"))`,
        "eval:[...document.querySelectorAll('dialog[open] h3')].at(-1).scrollIntoView()",
        "shot:설정",
      ],
    },
    {
      name: "timeline-today",
      title: "좁은 창의 타임라인에서 [오늘]을 누르면 오늘 칸이 다 보이고, 밀린 할 일은 점으로 줄어 제목이 보인다",
      fixes: ["#103"],
      steps: [
        "click-label:타임라인",
        "see:완료한 할 일 보기",
        "viewport:440,700",
        "click-text:오늘",
        `wait-for:((today, area) => today.left >= area.left + 200 && today.right <= area.right)(document.querySelector(".tk-tl-date[data-today]").getBoundingClientRect(), document.querySelector(".tk-timeline").getBoundingClientRect())`,
        'check:!document.querySelector(".tk-timeline").innerText.includes("밀림")',
        "shot:오늘",
      ],
    },
  ],
};
