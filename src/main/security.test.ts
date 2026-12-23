import { describe, expect, it } from "vitest";
import {
  type AppLocation,
  externalUrl,
  isAppUrl,
  loginItemStatusFrom,
  menuBarViewFrom,
  openAtLoginFrom,
} from "./security";

const packaged: AppLocation = {
  kind: "bundle",
  indexFile: "/Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html",
};
const dev: AppLocation = { kind: "devServer", url: "http://localhost:5173" };

describe("앱 주소 판정", () => {
  it("패키지 앱에서는 번들의 index.html만 앱 주소로 본다(쿼리·해시는 무시)", () => {
    expect(
      isAppUrl(
        "file:///Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html?state=%7B%7D",
        packaged,
      ),
    ).toBe(true);
    expect(
      isAppUrl("file:///Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html#x", packaged),
    ).toBe(true);
    expect(isAppUrl("file:///etc/passwd", packaged)).toBe(false);
    expect(isAppUrl("https://evil.example/", packaged)).toBe(false);
    expect(isAppUrl("HTTPS://evil.example/", packaged)).toBe(false);
  });

  it("개발 중에는 개발 서버와 같은 출처만 앱 주소로 본다", () => {
    expect(isAppUrl("http://localhost:5173/?state=1", dev)).toBe(true);
    expect(isAppUrl("http://localhost:5174/", dev)).toBe(false);
    expect(isAppUrl("http://evil.example/", dev)).toBe(false);
  });

  it("URL이 아닌 값은 앱 주소가 아니다", () => {
    expect(isAppUrl("", packaged)).toBe(false);
    expect(isAppUrl("not a url", packaged)).toBe(false);
  });
});

describe("앱 밖에서 열 주소", () => {
  it("http·https는 대소문자 상관없이 정규화해서 돌려준다", () => {
    expect(externalUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(externalUrl("HTTPS://Example.com/a")).toBe("https://example.com/a");
    expect(externalUrl("http://example.com")).toBe("http://example.com/");
  });

  it("메일과 전화 주소를 돌려준다", () => {
    expect(externalUrl("mailto:a@b.c")).toBe("mailto:a@b.c");
    expect(externalUrl("tel:010-1234-5678")).toBe("tel:010-1234-5678");
  });

  it("그 밖의 스킴은 열지 않는다", () => {
    for (const url of ["file:///etc/passwd", "javascript:alert(1)", "smb://host/share", "not a url"]) {
      expect(externalUrl(url)).toBeNull();
    }
  });
});

describe("화면이 보낸 메뉴 막대 아이콘의 메뉴 내용", () => {
  const view = {
    groups: [
      { kind: "slipped", tasks: [{ id: "t1", title: "명단 확인", time: null }] },
      { kind: "ongoing", tasks: [{ id: "t2", title: "팀 모임", time: "09:30" }] },
    ],
    more: 0,
    total: 2,
  };

  it("형식이 맞으면 같은 내용을 돌려준다. 할 일이 없는 메뉴도 맞다", () => {
    expect(menuBarViewFrom(view)).toEqual(view);
    expect(menuBarViewFrom({ groups: [], more: 0, total: 0 })).toEqual({ groups: [], more: 0, total: 0 });
  });

  it("모르는 칸은 버린다", () => {
    const extra = {
      ...view,
      groups: [{ ...view.groups[0], tasks: [{ ...view.groups[0].tasks[0], memo: "비밀" }] }],
      total: 1,
      x: 1,
    };
    expect(menuBarViewFrom(extra)).toEqual({
      groups: [{ kind: "slipped", tasks: [{ id: "t1", title: "명단 확인", time: null }] }],
      more: 0,
      total: 1,
    });
  });

  const task = (patch: object) => ({
    groups: [{ kind: "ongoing", tasks: [{ id: "t2", title: "팀 모임", time: "09:30", ...patch }] }],
    more: 0,
    total: 1,
  });

  it("형식이 틀리면 null이다: 묶음 배열, 아는 묶음 종류, 할 일의 id·제목은 문자열, 시각은 문자열 또는 null, 개수는 0 이상 정수", () => {
    expect(menuBarViewFrom(task({}))).not.toBeNull();
    expect(menuBarViewFrom(task({ time: null }))).not.toBeNull();
    for (const bad of [
      null,
      "menu",
      [],
      { groups: [], more: 0 },
      { ...view, groups: "x" },
      { groups: [{ kind: "done", tasks: [{ id: "t1", title: "a", time: null }] }], more: 0, total: 1 },
      { groups: [{ kind: "slipped", tasks: "x" }], more: 0, total: 0 },
      { groups: [null], more: 0, total: 0 },
      task({ id: 3 }),
      task({ title: null }),
      task({ time: undefined }),
      task({ time: 930 }),
      { groups: [], more: -1, total: -1 },
      { groups: [], more: 0, total: 0.5 },
      { ...view, total: "2" },
    ]) {
      expect(menuBarViewFrom(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("질의 결과의 속(묶음 순서, 빈 묶음, 개수 산술, 시각 형식)은 다시 확인하지 않고 받은 그대로 메뉴를 만든다", () => {
    const loose = {
      groups: [view.groups[1], { kind: "slipped", tasks: [] }, view.groups[0]],
      more: 3,
      total: 1,
    };
    expect(menuBarViewFrom(loose)).toEqual(loose);
    expect(menuBarViewFrom(task({ time: "9:30" }))?.groups[0].tasks[0].time).toBe("9:30");
  });
});

describe("맥 켤 때 자동 실행", () => {
  it("화면이 보낸 켜기·끄기는 참·거짓만 받는다", () => {
    expect(openAtLoginFrom(true)).toBe(true);
    expect(openAtLoginFrom(false)).toBe(false);
    for (const v of [undefined, null, 1, "true", {}, []]) expect(openAtLoginFrom(v)).toBeNull();
  });

  it("로그인 항목 상태는 OS가 주는 네 가지만 읽는다", () => {
    for (const v of ["enabled", "not-registered", "requires-approval", "not-found"])
      expect(loginItemStatusFrom(v)).toBe(v);
    for (const v of [undefined, "", "Enabled", "on", true]) expect(loginItemStatusFrom(v)).toBeNull();
  });
});
