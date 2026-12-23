// 쓰기를 막은 채 시나리오가 실패하면 다음 실행이 증거 폴더를 비우지 못하므로, 앱이 꺼질 때도 되돌린다
const LOCK_FOLDER =
  'main:((fs, dir) => { require("electron").app.once("will-quit", () => fs.chmodSync(dir, 0o755)); fs.chmodSync(dir, 0o555); return true; })(require("node:fs"), process.env.TASKER_DATA_DIR)';
const UNLOCK_FOLDER = 'main:(require("node:fs").chmodSync(process.env.TASKER_DATA_DIR, 0o755), true)';
const MEETING_DONE = 'd.tasks.find((t) => t.title === "리뷰 회의").completedAt !== null';

export default {
  title: "저장 실패(알림과 다시 저장)",
  code: ["src/renderer/src/app/App.tsx", "src/renderer/src/app/useTasker.ts", "src/main/persistence/index.ts"],
  scenarios: [
    {
      name: "save-retry",
      title:
        "저장에 실패하면 알림이 뜨고, 까닭을 없앤 뒤 [다시 저장]을 누르면 그동안 바꾼 것이 저장되고 알림이 사라진다",
      steps: [
        "see:밀린 할 일",
        "not-see:저장하지 못했습니다",
        LOCK_FOLDER,
        "click-label:리뷰 회의 완료",
        "see:저장하지 못했습니다",
        "shot:알림",
        UNLOCK_FOLDER,
        `data:!(${MEETING_DONE})`,
        "click-text:다시 저장",
        `data:${MEETING_DONE}`,
        'wait-for:!document.body.innerText.includes("저장하지 못했습니다")',
        "shot:저장한뒤",
      ],
    },
  ],
};
