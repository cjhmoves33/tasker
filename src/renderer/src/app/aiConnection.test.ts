import { describe, expect, it } from "vitest";
import { type AiChanged, AiRejection } from "../../../shared/domain";
import { aiRejectionText, changeNotice, claudeAppConfig, claudeCodeCommand, keptNotice } from "./aiConnection";

const changed = (did: AiChanged["did"], kind: AiChanged["kind"], name: string): AiChanged => ({
  did,
  kind,
  id: name,
  name,
});

describe("AI가 바꾼 뒤의 알림", () => {
  it.each([
    ["하나면 이름을 보인다", [changed("added", "task", "송년회 회의")], "AI가 추가함: 송년회 회의"],
    [
      "여러 개면 수를 보인다",
      [changed("edited", "task", "가"), changed("edited", "task", "나"), changed("edited", "task", "다")],
      "AI가 할 일 3개 고침",
    ],
    [
      "업무와 할 일이 섞이면 나눠 센다",
      [changed("added", "project", "송년회"), changed("added", "task", "가"), changed("added", "task", "나")],
      "AI가 업무 1개, 할 일 2개 추가함",
    ],
    [
      "여러 번 바꾼 것을 합치면 한 일마다 나눠 센다",
      [changed("added", "task", "가"), changed("completed", "task", "나"), changed("deleted", "project", "다")],
      "AI가 할 일 1개 추가함, 할 일 1개 완료함, 업무 1개 삭제함",
    ],
    ["남은 변경이 없으면 알리지 않는다", [], null],
  ])("%s", (_, changes, text) => {
    expect(changeNotice(changes)).toBe(text);
  });
});

describe("되돌리지 않고 남긴 것의 알림", () => {
  it("직접 고친 것이 하나면 이름을, 여럿이면 수를 보이고, 없으면 알리지 않는다", () => {
    expect(keptNotice([changed("added", "task", "손댄 일")])).toBe("직접 고친 것은 그대로 두었습니다: 손댄 일");
    expect(keptNotice([changed("added", "project", "송년회"), changed("added", "task", "가")])).toBe(
      "직접 고친 것은 그대로 두었습니다: 업무 1개, 할 일 1개",
    );
    expect(keptNotice([])).toBeNull();
  });
});

describe("연결하는 방법", () => {
  const launch = {
    command: "/Applications/Tasker.app/Contents/MacOS/Tasker",
    args: ["/Applications/Tasker.app/aiConnector.js", "/Users/me/Library/Application Support/Tasker"],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };

  it("Claude Code 명령은 공백이 든 경로를 따옴표로 감싼다", () => {
    expect(claudeCodeCommand(launch)).toBe(
      "claude mcp add --env ELECTRON_RUN_AS_NODE=1 --transport stdio --scope user tasker -- " +
        "/Applications/Tasker.app/Contents/MacOS/Tasker /Applications/Tasker.app/aiConnector.js " +
        "'/Users/me/Library/Application Support/Tasker'",
    );
  });

  it("경로의 작은따옴표도 명령을 깨지 않는다", () => {
    expect(claudeCodeCommand({ ...launch, args: ["/Users/me/it's/Tasker"] })).toMatch(
      / '\/Users\/me\/it'\\''s\/Tasker'$/,
    );
  });

  it("Claude 앱에 넣을 내용은 그대로 설정 파일이 되는 JSON이다", () => {
    expect(JSON.parse(claudeAppConfig(launch))).toEqual({ mcpServers: { tasker: launch } });
  });
});

describe("AI에게 알리는 거절 이유", () => {
  it("어느 것이 왜 안 되는지와 다음에 할 일을 말한다", () => {
    expect(aiRejectionText(new AiRejection("changed-since-read", "송년회 회의"))).toBe(
      '"송년회 회의": 읽은 뒤 Tasker에서 바뀌었습니다. 다시 읽고 고치세요.',
    );
  });
});
