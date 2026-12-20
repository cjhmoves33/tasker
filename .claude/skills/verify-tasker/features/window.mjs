const ANSWER_DETAIL_OPEN =
  '[...document.querySelectorAll("textarea")].some((i) => i.labels?.[0]?.innerText === "할 일 제목" && i.value === "질문 답변")';

export default {
  title: "창 닫기와 끄기(닫으면 숨기기, 다시 열기, 숨긴 채 설정, 끄기 전 저장)",
  code: ["src/main/index.ts", "src/renderer/src/app/useTasker.ts"],
  scenarios: [
    {
      name: "close-activate",
      title:
        "닫으면 창을 없애지 않고 숨긴다(데이터 불러오기·실행 취소 이력·저장을 화면이 맡는다). 다시 열면(activate) 같은 창, 다시 불러오지 않은 화면, 숨긴 채 설정",
      steps: [
        "click-text:다음 7일",
        "click-text:질문 답변",
        `wait-for:${ANSWER_DETAIL_OPEN}`,
        "eval:window.alive = true",
        'main:(() => { const { BrowserWindow } = require("electron"); const w = BrowserWindow.getAllWindows()[0]; w.close(); return !w.isDestroyed() && BrowserWindow.getAllWindows().length === 1 })()',
        'main:(() => { const { app, BrowserWindow } = require("electron"); app.emit("activate"); return BrowserWindow.getAllWindows().length === 1 })()',
        `check:window.alive === true && [...document.querySelectorAll("h3")].some((h) => h.textContent === "다음 7일") && ${ANSWER_DETAIL_OPEN}`,
        "shot:다시연뒤",
        "menu:설정…",
        'wait-for:document.querySelector("dialog[open]")?.innerText.includes("쉬는 날")',
        "wait:800",
        "shot:숨긴채설정",
      ],
    },
    {
      name: "quit-save",
      title: "바꾼 직후 끄면 남은 저장(beforeunload)을 끝내고 끝난다",
      // 화면은 300ms씩 묶어 저장하므로 체크하자마자 끄면 아직 저장하지 않은 체크다. 메뉴 막대 아이콘의 "종료"는 ⌘Q와 같은 길(before-quit)이다
      steps: [
        "see:밀린 할 일",
        "click-label:리뷰 회의 완료",
        "menu-bar:종료",
        "wait-exit",
        'data:d.tasks.find((t) => t.title === "리뷰 회의").completedAt !== null',
      ],
    },
  ],
};
