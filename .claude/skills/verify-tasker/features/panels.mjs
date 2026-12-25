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
const TIP = `[...document.querySelectorAll('${RAIL} [role=tooltip]')].find((t) => t.matches(":popover-open"))`;
const tipShows = (label) => `wait-for:${TIP}?.innerText === "${label}"`;
const TIP_SETTLED = "wait:300";
// 식에서 tip은 떠 있는 툴팁의, button은 그 이름의 단추의 자리다
const tipPlaced = (label, verdict) =>
  `check:((tip, button) => ${verdict})(${TIP}.getBoundingClientRect(), document.querySelector('${RAIL} [aria-label="${label}"]').getBoundingClientRect())`;
const TIP_BESIDE = "tip.left >= button.right && Math.abs(tip.top + tip.bottom - button.top - button.bottom) <= 2";
const TIP_ABOVE = "tip.bottom <= button.top && tip.left >= 0 && tip.right <= innerWidth";
const ARROW_MATCHES = `check:((arrow, tip) => arrow.content !== "none" && arrow.backgroundColor === tip.backgroundColor && arrow.backgroundColor !== "rgba(0, 0, 0, 0)")(getComputedStyle(${TIP}, "::before"), getComputedStyle(${TIP}))`;
const TRASH_ROW = `[...document.querySelectorAll('[aria-label="범위"] li')].find((li) => li.innerText.startsWith("휴지통"))`;
const LAST_FILTER = `[...document.querySelectorAll('[aria-label="걸러 보기"] .tk-hue-check')].at(-1)`;
const RAIL_LABELS = ["체크리스트", "캘린더", "검색 (⌘K)", "설정 (⌘,)", "사이드바 숨기기"];
const COUNT_MOTIONS =
  "eval:((animate) => { window.motions = 0; Element.prototype.animate = function (...args) { window.motions++; return animate.apply(this, args); }; })(Element.prototype.animate)";

export default {
  title:
    "사이드바와 창 폭(숨기기 단추와 움직임, 끌어서 접기, 접힌 상태 기억, 좁은 창에서 줄어든 상세 패널의 고른 폭, 확인 창), ⌘L로 목록에 포커스, 아이콘 바의 툴팁",
  code: [
    "src/themes/tasker/taskerTheme.ts",
    "src/renderer/src/app/usePanels.ts",
    "src/renderer/src/app/slideWidth.ts",
    "src/renderer/src/app/panelLayout.ts",
    "src/renderer/src/app/App.tsx",
  ],
  scenarios: [
    {
      name: "tooltip-lets-clicks-through",
      title: "아이콘 바의 툴팁이 떠 있어도 이웃한 단추와 사이드바의 범위가 눌린다",
      fixes: ["#134"],
      steps: [
        '--state={"view":"calendar"}',
        `hover:${RAIL} [aria-label="캘린더"]`,
        tipShows("캘린더"),
        "click-label:체크리스트",
        `wait-for:!!document.querySelector('input[placeholder^="할 일 추가"]')`,
        "click-text:다음 7일",
        `wait-for:[...document.querySelectorAll("h3")].some((h) => h.textContent === "다음 7일")`,
        `hover:${RAIL} [aria-label="체크리스트"]`,
        tipShows("체크리스트"),
        TIP_SETTLED,
        `check:((tip, row) => [tip, row].every((r) => r.left < 110 && 110 < r.right && r.top < 26 && 26 < r.bottom))(${TIP}.getBoundingClientRect(), [...document.querySelectorAll('[aria-label="범위"] li')].find((li) => li.innerText.startsWith("오늘")).getBoundingClientRect())`,
        "click-at:110,26",
        `wait-for:[...document.querySelectorAll("h3")].some((h) => h.textContent === "오늘")`,
      ],
    },
    ...["light", "dark"].map((theme) => ({
      name: `tooltip-beside-${theme}`,
      title: `키보드로 아이콘 바의 단추를 옮겨 다니면 저마다 오른쪽에 같은 색 화살표가 붙은 툴팁이 뜬다(${theme === "dark" ? "다크" : "라이트"})`,
      fixes: ["#134"],
      steps: [
        `--theme=${theme}`,
        `eval:document.querySelector('${RAIL} [aria-label="체크리스트"]').focus()`,
        "key:Tab",
        "key:Shift+Tab",
        ...RAIL_LABELS.flatMap((label, i) => [
          ...(i > 0 ? ["key:Tab"] : []),
          tipShows(label),
          TIP_SETTLED,
          tipPlaced(label, TIP_BESIDE),
          ARROW_MATCHES,
          ...(i < 2 ? [`shot:${label}`] : []),
        ]),
      ],
      look: "체크리스트.png, 캘린더.png: 화살표가 단추를 가리키고 툴팁과 한 덩어리로 보인다",
    })),
    {
      name: "tooltip-above-at-bottom",
      title: "아이콘 바가 아래로 가면 툴팁은 단추 위에 화살표 없이 뜨고 창 밖으로 나가지 않는다",
      steps: [
        "viewport:400,600",
        ...[...RAIL_LABELS.slice(0, -1), "사이드바 보이기"].flatMap((label) => [
          `hover:${RAIL} [aria-label="${label}"]`,
          tipShows(label),
          TIP_SETTLED,
          tipPlaced(label, TIP_ABOVE),
        ]),
        `check:getComputedStyle(${TIP}, "::before").content === "none"`,
        "shot:아래",
      ],
    },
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
        "click-text:팀 모임",
        `wait-for:${DETAIL_OPEN}`,
        "wait:600",
        COUNT_MOTIONS,
        "viewport:600,600",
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
      name: "narrow-detail-widen-undone",
      title:
        "좁은 창에서 상세 패널을 넓히다 되돌아오거나, 누르다 조금 흔들리거나, 이미 최소 폭인데 더 좁혀도 창을 넓힐 때 고른 폭으로 돌아온다",
      fixes: ["#103"],
      steps: [
        "click-text:팀 모임",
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
      name: "wide-detail",
      title: "넓은 창에서는 상세 패널을 열어도 사이드바를 두고, 숨기기는 사이드바만 숨긴다",
      steps: [
        "click-text:팀 모임",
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
      name: "handle-enter",
      title: "사이드바 손잡이에서 Enter로 접었다 펴면, 좁아서 줄어들어 있었어도 고른 폭을 잃지 않는다",
      fixes: ["#103"],
      steps: [
        "click-text:팀 모임",
        ...[
          ["1320,828", "272"],
          ["960,600", "200"],
        ].flatMap(([size, shown]) => [
          `viewport:${size}`,
          `wait-for:${SIDEBAR_WIDTH} === "${shown}"`,
          `eval:document.querySelector('${SIDEBAR_HANDLE}').focus()`,
          "key:Enter",
          `wait-for:${SIDEBAR_HIDDEN}`,
          "key:Enter",
          `wait-for:${SIDEBAR_SHOWN} && ${SIDEBAR_WIDTH} === "${shown}"`,
        ]),
        "viewport:1320,828",
        `wait-for:${SIDEBAR_WIDTH} === "272"`,
      ],
    },
    {
      name: "handle-enter-narrower",
      title:
        "넓은 창에서 끌어 접거나 접은 채 다시 켠 사이드바를, 좁은 창에서 손잡이의 Enter로 펴도 고른 폭을 잃지 않는다",
      fixes: ["#103"],
      steps: [
        `hover:${SIDEBAR_HANDLE}`,
        "drag:78,0",
        `wait-for:${SIDEBAR_WIDTH} === "350"`,
        ...[[], ["eval:(window.tkBeforeReload = true, setTimeout(() => location.reload(), 0), true)"]].flatMap(
          (reload) => [
            `hover:${SIDEBAR_HANDLE}`,
            "drag:-340,0",
            `wait-for:${SIDEBAR_HIDDEN}`,
            ...reload,
            `wait-for:!window.tkBeforeReload && ${SIDEBAR_HIDDEN}`,
            "click-text:팀 모임",
            `wait-for:${DETAIL_OPEN}`,
            "viewport:960,600",
            `eval:document.querySelector('${SIDEBAR_HANDLE}').focus()`,
            "key:Enter",
            `wait-for:${SIDEBAR_SHOWN} && ${SIDEBAR_WIDTH} === "200"`,
            "viewport:1320,828",
            `wait-for:${SIDEBAR_WIDTH} === "350"`,
          ],
        ),
      ],
    },
    {
      name: "handle-drag-narrower",
      title:
        "접은 사이드바를 좁은 창에서 끌어 펴도, 끌어 접었거나 접은 채 다시 켰어도, 창을 넓히면 고른 폭으로 돌아온다",
      fixes: ["#103"],
      steps: [
        `hover:${SIDEBAR_HANDLE}`,
        "drag:78,0",
        `wait-for:${SIDEBAR_WIDTH} === "350"`,
        "click-text:팀 모임",
        `wait-for:${DETAIL_OPEN}`,
        ...[
          { collapse: ["click-label:사이드바 숨기기"], dx: 250 },
          { collapse: [`hover:${SIDEBAR_HANDLE}`, "drag:-340,0"], dx: 41 },
          {
            collapse: [
              "click-label:사이드바 숨기기",
              `wait-for:${SIDEBAR_HIDDEN}`,
              "eval:(window.tkBeforeReload = true, setTimeout(() => location.reload(), 0), true)",
              "wait-for:!window.tkBeforeReload",
              "click-text:팀 모임",
            ],
            dx: 250,
          },
        ].flatMap(({ collapse, dx }) => [
          ...collapse,
          `wait-for:${SIDEBAR_HIDDEN} && ${DETAIL_OPEN}`,
          "viewport:960,600",
          SIDEBAR_SETTLED,
          `hover:${SIDEBAR_HANDLE}`,
          `drag:${dx},0`,
          `wait-for:${SIDEBAR_SHOWN} && ${SIDEBAR_WIDTH} === "200"`,
          "viewport:1320,828",
          `wait-for:${SIDEBAR_WIDTH} === "350"`,
        ]),
      ],
    },
    {
      name: "sidebar-scroll",
      title:
        "사이드바의 내용이 창보다 길면 스크롤해 휴지통까지 누를 수 있고, 접고 펴거나 폭을 바꿔도 창 전체에는 스크롤이 생기지 않는다. 캘린더 뷰의 사이드바도 같고, 거기서 굴린 만큼 체크리스트 뷰가 내려가 있지 않다",
      fixes: ["#165"],
      steps: [
        "viewport:1100,600",
        `check:${TRASH_ROW}.getBoundingClientRect().top > innerHeight`,
        whileToggling(SLIDES_WITH_CENTER_PINNED),
        whileToggling(SLIDES_WITH_CENTER_PINNED),
        `hover:${SIDEBAR_HANDLE}`,
        "drag:60,0",
        `wait-for:${SIDEBAR_WIDTH} === "332"`,
        "check:document.documentElement.scrollHeight <= innerHeight",
        "hover-text:마감 임박",
        "wheel:0,600",
        `wait-for:${TRASH_ROW}.getBoundingClientRect().bottom <= innerHeight`,
        "check:document.documentElement.scrollHeight <= innerHeight",
        "wait:300",
        "shot:굴린뒤",
        "click-text:휴지통",
        `wait-for:[...document.querySelectorAll("h3")].some((h) => h.textContent === "휴지통")`,
        "click-label:캘린더",
        "see:2026년 12월",
        // 리스트를 많이 만드는 대신 창을 낮춰 다섯 줄이 넘치게 한다
        "viewport:1100,160",
        `check:${LAST_FILTER}.getBoundingClientRect().bottom > innerHeight`,
        "hover-text:동호회",
        "wheel:0,600",
        `wait-for:${LAST_FILTER}.getBoundingClientRect().bottom <= innerHeight`,
        "click-label:체크리스트",
        `wait-for:document.querySelector('[aria-label="범위"]')?.scrollTop === 0`,
      ],
    },
    {
      name: "handle-both-sides",
      title: "접은 사이드바의 손잡이는 아이콘 바 쪽에서도 잡힌다",
      fixes: ["#103"],
      steps: [
        `hover:${SIDEBAR_HANDLE}`,
        "drag:-262,0",
        `wait-for:${SIDEBAR_HIDDEN}`,
        `hover:${SIDEBAR_HANDLE}`,
        "move-by:-5,0",
        "drag:250,0",
        `wait-for:${SIDEBAR_SHOWN}`,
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
      name: "confirm-stays",
      title: "사이드바에서 연 확인 창은 창을 좁혀 사이드바가 숨어도 남고, Esc는 그 창만 닫는다",
      fixes: ["#70"],
      steps: [
        "click-text:팀 모임",
        "hover-text:대기 중",
        "click-label:'대기 중' 태그 메뉴",
        "wait:400",
        "click-text:삭제",
        "see:'대기 중' 태그를 삭제할까요?",
        "viewport:600,600",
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
        'wait-for:document.activeElement?.closest("li")?.innerText.includes("교육 자료 목록 확인") && document.activeElement.matches(":focus-visible")',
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
