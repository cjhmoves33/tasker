const ONLY_THREE_SIZES = "text-sizes:12,14,17";

export default {
  title: "글자 크기(작은 글자 12px, 본문 14px, 제목 17px만. 단계가 늘면 남은 기간 같은 핵심이 가장 작은 글자가 된다)",
  code: [
    "src/themes/tasker/taskerTheme.ts",
    "src/renderer/src/views/calendar.css",
    "src/renderer/src/views/timeline.css",
  ],
  scenarios: [
    {
      name: "three-sizes",
      title: "주요 화면의 글자가 세 크기 가운데 하나다",
      steps: [
        "click-text:스탠드업",
        "wait:500",
        ONLY_THREE_SIZES,
        "click-label:캘린더",
        "see:2026년 12월",
        // 사이드바가 미끄러지며 접히는 동안 누르면 [주]를 빗맞는다
        "wait:900",
        ONLY_THREE_SIZES,
        "click-label:주",
        `wait-for:document.querySelector('[data-time="10:00:00"]') && document.body.innerText.includes("7일 (월)")`,
        ONLY_THREE_SIZES,
        "click-label:타임라인",
        "see:접근성 점검",
        ONLY_THREE_SIZES,
        "click-label:설정 (⌘,)",
        "see:쉬는 날",
        "wait:800",
        ONLY_THREE_SIZES,
        "key:Escape",
        "key:Meta+KeyK",
        "type:리뷰",
        "see:리뷰 회의",
        ONLY_THREE_SIZES,
        "shot:검색",
      ],
    },
  ],
};
