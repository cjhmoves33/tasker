const SIDEBAR_SHOWN = `!!document.querySelector('[aria-label="사이드바 숨기기"]')`;
const SIDEBAR_HIDDEN = `!!document.querySelector('[aria-label="사이드바 보이기"]')`;
const DETAIL_OPEN = '[...document.querySelectorAll("textarea")].some((i) => i.labels?.[0]?.innerText === "할 일 제목")';
const SIDEBAR_WIDTH = `document.querySelector('[aria-label="사이드바 폭 조절"]')?.getAttribute("aria-valuenow")`;
const RAIL = '[aria-label="뷰 전환"]';
const RAIL_LINE = `getComputedStyle(document.querySelector('${RAIL}')).borderRightWidth === "1px"`;
const SIDEBAR_HANDLE = '[aria-label="사이드바 폭 조절"]';
const SIDEBAR_HANDLE_LINE = `((h) => h.getBoundingClientRect().width > 0 && getComputedStyle(h).backgroundColor !== "rgba(0, 0, 0, 0)")(document.querySelector('${SIDEBAR_HANDLE}'))`;
// 프레임마다 손잡이 자리와 선을 잰다. 아이콘바 선에서 떨어져 움직이는 동안은 선이 있고, 다 접힌 뒤에는 없어야 한다
const lineFollowsClosing = (startClosing) =>
  `check:(async () => {
    const frames = [];
    const railEnd = document.querySelector('${RAIL}').getBoundingClientRect().right;
    const measure = () => frames.push({ left: document.querySelector('${SIDEBAR_HANDLE}').getBoundingClientRect().left, line: ${SIDEBAR_HANDLE_LINE} });
    ${startClosing};
    for (const start = performance.now(); performance.now() - start < 400; ) await new Promise((r) => requestAnimationFrame(() => r(measure())));
    const sliding = frames.filter((f) => f.left > railEnd + 4);
    return sliding.length > 3 && sliding.every((f) => f.line) && !frames.at(-1).line;
  })()`;
const DETAIL_HANDLE = '[aria-label="상세 패널 폭 조절"]';
const detailWidth = (px) =>
  `wait-for:Math.round(document.querySelector('[aria-label="상세"]')?.getBoundingClientRect().width) === ${px}`;
// 단추로 접고 펴는 사이드바는 225ms 동안 움직인다
const SIDEBAR_SETTLED = "wait:300";
const TOGGLE_SIDEBAR = `document.querySelector('[aria-label="사이드바 숨기기"], [aria-label="사이드바 보이기"]').click()`;
// 단추를 누르고 프레임마다 사이드바의 끝, 중앙 뷰의 오른쪽 끝, 창 안쪽 폭(스크롤바가 생기면 준다)을 잰다
const whileToggling = (verdict) =>
  `check:(async () => {
    const edges = { sidebar: new Set(), center: new Set(), page: new Set() };
    const measure = () => {
      edges.sidebar.add(Math.round(document.querySelector('[aria-label="사이드바 폭 조절"]').getBoundingClientRect().left));
      edges.center.add(Math.round([...document.querySelectorAll("button")].find((b) => b.textContent === "추가").getBoundingClientRect().right));
      edges.page.add(document.documentElement.clientWidth);
    };
    measure();
    ${TOGGLE_SIDEBAR};
    for (const start = performance.now(); performance.now() - start < 400; ) await new Promise((r) => requestAnimationFrame(() => r(measure())));
    return ${verdict};
  })()`;
const SLIDES_WITH_CENTER_PINNED = "edges.sidebar.size > 5 && edges.center.size === 1 && edges.page.size === 1";
const JUMPS = "edges.sidebar.size === 2 && edges.center.size === 1";
const COUNT_MOTIONS =
  "eval:((animate) => { window.motions = 0; Element.prototype.animate = function (...args) { window.motions++; return animate.apply(this, args); }; })(Element.prototype.animate)";

export default {
  title:
    "사이드바와 창 폭(숨기기 단추와 움직임, 끌어서 접기, 접힌 상태 기억, 좁은 창에서 숨기기와 다시 열기, 상세 패널 닫기, 확인 창), ⌘L로 목록에 포커스",
  code: [
    "src/renderer/src/app/usePanels.ts",
    "src/renderer/src/app/slideWidth.ts",
    "src/renderer/src/app/panelLayout.ts",
    "src/renderer/src/app/App.tsx",
  ],
  scenarios: [
    {
      name: "slide-together",
      title: "단추로 접고 펴면 사이드바와 중앙 뷰의 폭이 함께 변하고, 중앙 뷰의 오른쪽 끝은 움직이지 않는다",
      steps: [
        whileToggling(SLIDES_WITH_CENTER_PINNED),
        `check:${SIDEBAR_HIDDEN}`,
        "shot:접은뒤",
        whileToggling(SLIDES_WITH_CENTER_PINNED),
        `check:${SIDEBAR_SHOWN}`,
        "shot:편뒤",
      ],
    },
    {
      name: "one-line-when-hidden",
      title:
        "사이드바를 접으면 아이콘바와 중앙 뷰 사이에 선이 하나만 남고, 접힌 손잡이를 끌어 다시 열면 사이드바 오른쪽 선이 돌아온다",
      fixes: ["950808c"],
      steps: [
        `check:${RAIL_LINE} && ${SIDEBAR_HANDLE_LINE}`,
        "click-label:사이드바 숨기기",
        `wait-for:${SIDEBAR_HIDDEN}`,
        SIDEBAR_SETTLED,
        `check:${RAIL_LINE} && !(${SIDEBAR_HANDLE_LINE})`,
        "shot:접은뒤",
        `hover:${SIDEBAR_HANDLE}`,
        "drag:272,0",
        `wait-for:${SIDEBAR_SHOWN}`,
        SIDEBAR_SETTLED,
        `check:${RAIL_LINE} && ${SIDEBAR_HANDLE_LINE}`,
      ],
      look: "접은뒤.png: 아이콘바 오른쪽 선이 다른 구분선과 같은 굵기다",
    },
    {
      name: "line-follows-closing",
      title: "단추로 접는 동안 사이드바 오른쪽 선이 끝을 따라가다 다 접힌 뒤에 사라지고, 펴다가 곧바로 접어도 그렇다",
      fixes: ["#95"],
      steps: [
        lineFollowsClosing(`document.querySelector('[aria-label="사이드바 숨기기"]').click()`),
        `check:${SIDEBAR_HIDDEN}`,
        lineFollowsClosing(
          `document.querySelector('[aria-label="사이드바 보이기"]').click(); await new Promise((r) => setTimeout(r, 80)); document.querySelector('[aria-label="사이드바 숨기기"]').click()`,
        ),
        `check:${SIDEBAR_HIDDEN}`,
      ],
    },
    {
      name: "slide-reduced-motion",
      title: "맥의 동작 줄이기를 켜면 단추를 눌러도 움직임 없이 바로 바뀐다",
      steps: [
        "eval:((real) => { window.matchMedia = (query) => (query.includes('reduced-motion') ? { matches: true } : real(query)); })(window.matchMedia.bind(window))",
        whileToggling(JUMPS),
        whileToggling(JUMPS),
      ],
    },
    {
      name: "no-motion-without-button",
      title: "창이 좁아져 숨을 때와 끌어서 접을 때는 움직임 없이 바로 바뀐다",
      steps: [
        "click-text:스탠드업",
        `wait-for:${DETAIL_OPEN}`,
        "wait:600",
        COUNT_MOTIONS,
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "viewport:1320,828",
        `wait-for:${SIDEBAR_SHOWN}`,
        'hover:[aria-label="사이드바 폭 조절"]',
        "drag:-262,0",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "wait:100",
        "check:window.motions === 0",
      ],
    },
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
      name: "narrow-detail-resize",
      title: "가장 넓힌 상세 패널이 좁은 창에서 줄어들어도 보이는 폭에서부터 끌거나 방향키로 좁힐 수 있다",
      fixes: ["02c9845"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        `hover:${DETAIL_HANDLE}`,
        "drag:-300,0",
        detailWidth(560),
        "viewport:960,600",
        detailWidth(464),
        "shot:좁힌창",
        `eval:document.querySelector('${DETAIL_HANDLE}').focus()`,
        "key:ArrowRight",
        detailWidth(454),
        `hover:${DETAIL_HANDLE}`,
        "drag:60,0",
        detailWidth(394),
        "shot:끌어좁힌뒤",
        "viewport:1320,828",
        detailWidth(394),
      ],
    },
    {
      name: "narrow-detail-overdrag",
      title: "좁은 창에서 상세 패널을 한도 너머로 끌어 넓혀도 다시 끌어 좁힐 수 있다",
      fixes: ["02c9845"],
      steps: [
        "viewport:960,600",
        "click-text:스탠드업",
        detailWidth(360),
        `hover:${DETAIL_HANDLE}`,
        "drag:-300,0",
        detailWidth(464),
        `hover:${DETAIL_HANDLE}`,
        "drag:60,0",
        detailWidth(404),
      ],
    },
    {
      name: "narrow-detail-restores",
      title:
        "좁은 창에서 줄어든 상세 패널은 더 좁히지 않으면(누르기만 하거나 넓히려 해도) 창을 넓힐 때 고른 폭으로 돌아온다",
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        `hover:${DETAIL_HANDLE}`,
        "drag:-140,0",
        detailWidth(500),
        ...[
          [],
          [`hover:${DETAIL_HANDLE}`, "mouse-down", "mouse-up"],
          [`hover:${DETAIL_HANDLE}`, "drag:-50,0"],
          [`hover:${DETAIL_HANDLE}`, "mouse-down", "move-by:60,0", "move-by:-90,0", "mouse-up"],
          [`eval:document.querySelector('${DETAIL_HANDLE}').focus()`, "key:ArrowLeft"],
        ].flatMap((input) => [
          "viewport:960,600",
          detailWidth(464),
          ...input,
          detailWidth(464),
          "viewport:1320,828",
          detailWidth(500),
        ]),
      ],
    },
    {
      name: "narrow-detail-keeps-sidebar",
      title: "좁을 때 다시 연 사이드바는 상세 패널 손잡이를 누르거나 끌어도 그대로 있다",
      fixes: ["02c9845"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        `hover:${DETAIL_HANDLE}`,
        "drag:-300,0",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "click-label:사이드바 보이기",
        SIDEBAR_SETTLED,
        detailWidth(552),
        ...[
          ["mouse-down", "mouse-up"],
          ["drag:-50,0"],
          ["mouse-down", "move-by:60,0", "move-by:-90,0", "mouse-up"],
        ].flatMap((input) => [
          `hover:${DETAIL_HANDLE}`,
          ...input,
          "wait:200",
          `check:${SIDEBAR_SHOWN}`,
          detailWidth(552),
        ]),
        `hover:${DETAIL_HANDLE}`,
        "drag:60,0",
        detailWidth(492),
        `check:${SIDEBAR_SHOWN}`,
        "shot:좁힌뒤",
      ],
    },
    ...[
      ["calendar", "캘린더"],
      ["timeline", "타임라인"],
    ].map(([view, label]) => ({
      name: `narrow-detail-widen-${view}`,
      title: `좁은 창의 ${label}에서 최소 폭으로 줄어든 상세 패널도 끌기와 방향키로 넓히고 좁힐 수 있고, 창을 넓혀도 보이던 폭 그대로다`,
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        `click-label:${label}`,
        "viewport:960,600",
        detailWidth(332),
        `hover:${DETAIL_HANDLE}`,
        "drag:-60,0",
        detailWidth(392),
        `hover:${DETAIL_HANDLE}`,
        "drag:-300,0",
        detailWidth(464),
        "check:getSelection().isCollapsed",
        "shot:끝까지넓힌뒤",
        `hover:${DETAIL_HANDLE}`,
        "drag:40,0",
        detailWidth(424),
        `eval:document.querySelector('${DETAIL_HANDLE}').focus()`,
        "key:ArrowLeft",
        detailWidth(434),
        "viewport:1320,828",
        "wait:200",
        detailWidth(434),
      ],
    })),
    {
      name: "narrow-detail-widen-undone",
      title:
        "좁은 창에서 상세 패널을 넓히다 되돌아오거나, 누르다 조금 흔들리거나, 이미 최소 폭인데 더 좁혀도 창을 넓힐 때 고른 폭으로 돌아온다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        `hover:${DETAIL_HANDLE}`,
        "drag:-140,0",
        detailWidth(500),
        "click-label:캘린더",
        ...[
          ["mouse-down", "mouse-up"],
          ["mouse-down", "move-by:-50,0", detailWidth(382), "move-by:50,0", detailWidth(332), "mouse-up"],
          ["mouse-down", "move-by:-50,0", detailWidth(382), "move-by:70,0", detailWidth(332), "mouse-up"],
          ["drag:-3,0"],
          ["drag:1,0"],
          ["drag:60,0"],
          [`eval:document.querySelector('${DETAIL_HANDLE}').focus()`, "key:ArrowRight"],
        ].flatMap((input) => [
          "viewport:960,600",
          detailWidth(332),
          `hover:${DETAIL_HANDLE}`,
          ...input,
          "wait:200",
          detailWidth(332),
          "viewport:1320,828",
          detailWidth(500),
        ]),
      ],
    },
    {
      name: "narrow-detail-widen-remembered",
      title:
        "좁은 창의 캘린더에서 넓힌 상세 패널은 다른 뷰에 다녀와도 그대로이고, 창을 넓히거나 상세 패널을 닫으면 앱이 맞춘 폭에서 다시 시작한다",
      fixes: ["#103"],
      steps: [
        "click-text:스탠드업",
        detailWidth(360),
        "click-label:캘린더",
        "viewport:960,600",
        detailWidth(332),
        `hover:${DETAIL_HANDLE}`,
        "drag:-300,0",
        detailWidth(464),
        ...["체크리스트", "캘린더", "타임라인", "캘린더"].flatMap((label) => [
          `click-label:${label}`,
          "wait:200",
          detailWidth(464),
        ]),
        "viewport:1320,828",
        detailWidth(464),
        "viewport:960,600",
        detailWidth(332),
        `hover:${DETAIL_HANDLE}`,
        "drag:-60,0",
        detailWidth(392),
        "click-label:상세 패널 닫기 (Esc)",
        `wait-for:!(${DETAIL_OPEN})`,
        "click-label:체크리스트",
        "click-text:스탠드업",
        detailWidth(392),
        "click-label:캘린더",
        detailWidth(332),
        // 1200px 창에서 430은 캘린더에는 그냥 맞고 타임라인에는 맞지 않는 폭이다
        "viewport:1200,828",
        detailWidth(392),
        `hover:${DETAIL_HANDLE}`,
        "drag:-68,0",
        detailWidth(460),
        "click-label:타임라인",
        "wait:200",
        detailWidth(460),
        `hover:${DETAIL_HANDLE}`,
        "drag:30,0",
        ...["타임라인", "캘린더", "타임라인"].flatMap((label) => [
          `click-label:${label}`,
          "wait:200",
          detailWidth(430),
        ]),
      ],
    },
    {
      name: "narrow-detail-widen-hides-sidebar",
      title:
        "좁을 때 다시 연 사이드바 때문에 상세 패널의 자리가 모자라면 끌어 넓힐 때만 사이드바를 숨기고, 누르다 조금 흔들리거나 좁히거나 넓히다 되돌아오면 둔다",
      fixes: ["#103"],
      steps: [
        "viewport:1110,600",
        "click-text:스탠드업",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "click-label:사이드바 보이기",
        SIDEBAR_SETTLED,
        detailWidth(342),
        `hover:${DETAIL_HANDLE}`,
        "drag:8,0",
        detailWidth(334),
        `check:${SIDEBAR_SHOWN}`,
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "click-label:사이드바 보이기",
        SIDEBAR_SETTLED,
        detailWidth(332),
        ...[
          ["mouse-down", "mouse-up"],
          ["drag:-3,0"],
          ["mouse-down", "move-by:-60,0", `wait-for:${SIDEBAR_HIDDEN}`, detailWidth(392), "move-by:60,0", "mouse-up"],
        ].flatMap((input) => [
          `hover:${DETAIL_HANDLE}`,
          ...input,
          "wait:200",
          `check:${SIDEBAR_SHOWN}`,
          detailWidth(332),
        ]),
        `hover:${DETAIL_HANDLE}`,
        "drag:-60,0",
        `wait-for:${SIDEBAR_HIDDEN}`,
        detailWidth(392),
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
        SIDEBAR_SETTLED,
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
      name: "hidden-memory",
      title: "끝까지 끌면 접히고, 앱을 다시 열어도 접혀 있으며, 단추로 다시 보인다",
      steps: [
        'hover:[aria-label="사이드바 폭 조절"]',
        "drag:-262,0",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "shot:접은뒤",
        // 다시 불러오기 전 화면이 wait-for를 먼저 참으로 만들지 않게 표시를 두고 그것이 사라진 뒤를 본다
        "eval:(window.tkBeforeReload = true, setTimeout(() => location.reload(), 0), true)",
        `wait-for:!window.tkBeforeReload && ${SIDEBAR_HIDDEN}`,
        "click-label:사이드바 보이기",
        `wait-for:${SIDEBAR_SHOWN} && ${SIDEBAR_WIDTH} === "272"`,
      ],
    },
    {
      name: "narrow-calendar",
      title: "좁은 창의 캘린더는 사이드바를 숨기고, 단추로 다시 열어 리스트를 끄고 켤 수 있다",
      steps: [
        '--state={"view":"calendar"}',
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        "shot:숨은뒤",
        "click-label:사이드바 보이기",
        `wait-for:${SIDEBAR_SHOWN}`,
        SIDEBAR_SETTLED,
        "see:관리자 주문 목록 개선",
        "click-label:샵바이",
        'wait-for:!document.body.innerText.includes("관리자 주문 목록 개선")',
        "shot:끈뒤",
        "click-label:샵바이",
        "see:관리자 주문 목록 개선",
      ],
    },
    {
      name: "confirm-stays",
      title: "사이드바에서 연 확인 창은 창을 좁혀 사이드바가 숨어도 남고, Esc는 그 창만 닫는다",
      fixes: ["#70"],
      steps: [
        "click-text:스탠드업",
        "hover-text:대기 중",
        "click-label:'대기 중' 태그 메뉴",
        "wait:400",
        "click-text:삭제",
        "see:'대기 중' 태그를 삭제할까요?",
        "viewport:960,600",
        `wait-for:${SIDEBAR_HIDDEN}`,
        SIDEBAR_SETTLED,
        "see:'대기 중' 태그를 삭제할까요?",
        "shot:좁힌뒤",
        "key:Escape",
        `wait-for:!document.body.innerText.includes("태그를 삭제할까요")`,
        `check:${DETAIL_OPEN}`,
        "click-label:캘린더",
        "see:2026년 12월",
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
