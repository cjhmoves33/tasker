import { describe, expect, it } from "vitest";
import { dragDetail, fitPanels } from "./panelLayout";

const LEFT_RAIL = 56;
const IN_DEFAULT_WINDOW = 1320 - LEFT_RAIL;
const IN_NARROWEST_WINDOW = 960 - LEFT_RAIL;

const base = {
  view: "checklist" as const,
  sidebar: 272,
  isSidebarCollapsed: false,
  isSidebarReopenedWhileNarrow: false,
  openDetailWidth: 360,
  isDetailWidenedWhileNarrow: false,
};

describe("좁은 창의 틀 (fitPanels)", () => {
  it("기본 폭에서는 사이드바와 상세 패널을 고른 폭 그대로 둔다", () => {
    expect(fitPanels({ ...base, available: IN_DEFAULT_WINDOW })).toEqual({
      isTooNarrowForSidebar: false,
      isSidebarHidden: false,
      detailWidth: 360,
      center: 632,
    });
  });

  it("960px 창에서 상세 패널을 열면 사이드바를 숨겨 가운데 칸을 넓힌다", () => {
    expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW })).toEqual({
      isTooNarrowForSidebar: true,
      isSidebarHidden: true,
      detailWidth: 360,
      center: 544,
    });
  });

  it("상세 패널이 닫혀 있으면 960px 창에서도 사이드바를 둔다", () => {
    expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW, openDetailWidth: null })).toEqual({
      isTooNarrowForSidebar: false,
      isSidebarHidden: false,
      detailWidth: 0,
      center: 632,
    });
  });

  it("캘린더는 상세 패널을 열면 월 뷰의 하루 칸 100px(가운데 칸 700)을 지키려고 사이드바를 숨긴다", () => {
    expect(fitPanels({ ...base, view: "calendar", available: IN_DEFAULT_WINDOW })).toEqual({
      isTooNarrowForSidebar: true,
      isSidebarHidden: true,
      detailWidth: 360,
      center: 904,
    });
    expect(fitPanels({ ...base, view: "calendar", available: 1100 })).toEqual({
      isTooNarrowForSidebar: true,
      isSidebarHidden: true,
      detailWidth: 360,
      center: 740,
    });
  });

  it("캘린더 격자에는 바깥 여백이 없어, 가운데 칸이 월 뷰의 하루 칸 7개(700)만 되면 사이드바를 둔다", () => {
    const sidebarAndDetail = base.sidebar + base.openDetailWidth;
    expect(fitPanels({ ...base, view: "calendar", available: sidebarAndDetail + 700 }).isSidebarHidden).toBe(false);
    expect(fitPanels({ ...base, view: "calendar", available: sidebarAndDetail + 699 }).isSidebarHidden).toBe(true);
  });

  it("캘린더도 상세 패널이 닫혀 있고 넉넉하면 사이드바를 둔다", () => {
    expect(
      fitPanels({ ...base, view: "calendar", available: IN_DEFAULT_WINDOW, openDetailWidth: null }).isSidebarHidden,
    ).toBe(false);
  });

  it("상세 패널은 최소 폭(332) 아래로 줄이지 않는다: 960px 창의 캘린더는 가운데 칸 572", () => {
    expect(fitPanels({ ...base, view: "calendar", available: IN_NARROWEST_WINDOW })).toEqual({
      isTooNarrowForSidebar: true,
      isSidebarHidden: true,
      detailWidth: 332,
      center: 572,
    });
  });

  it("좁은 창에서 상세 패널을 직접 넓히면 어느 뷰든 가운데 칸을 440까지 내준다", () => {
    for (const view of ["checklist", "calendar", "timeline"] as const) {
      const widened = { ...base, view, available: IN_NARROWEST_WINDOW, isDetailWidenedWhileNarrow: true };
      expect(fitPanels({ ...widened, openDetailWidth: 400 })).toMatchObject({ detailWidth: 400, center: 504 });
      expect(fitPanels({ ...widened, openDetailWidth: 560 })).toMatchObject({ detailWidth: 464, center: 440 });
    }
  });

  it("숨긴 사이드바를 사용자가 다시 열면 두고, 상세 패널이 최소 폭까지 내준다", () => {
    expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW, isSidebarReopenedWhileNarrow: true })).toEqual({
      isTooNarrowForSidebar: true,
      isSidebarHidden: false,
      detailWidth: 332,
      center: 300,
    });
  });

  describe("타임라인은 사이드바가 없다", () => {
    const timeline = { ...base, view: "timeline" as const };

    it("기본 창에서는 상세 패널을 고른 폭 그대로 둔다", () => {
      expect(fitPanels({ ...timeline, available: IN_DEFAULT_WINDOW })).toEqual({
        isTooNarrowForSidebar: false,
        isSidebarHidden: false,
        detailWidth: 360,
        center: 904,
      });
    });

    it("업무 이름 칸과 2주(가운데 칸 768)를 지키려고 상세 패널만 최소 폭까지 줄인다", () => {
      expect(fitPanels({ ...timeline, available: IN_NARROWEST_WINDOW })).toEqual({
        isTooNarrowForSidebar: false,
        isSidebarHidden: false,
        detailWidth: 332,
        center: 572,
      });
    });

    it("상세 패널이 닫혀 있으면 가운데 칸이 전부다", () => {
      expect(fitPanels({ ...timeline, available: IN_NARROWEST_WINDOW, openDetailWidth: null })).toEqual({
        isTooNarrowForSidebar: false,
        isSidebarHidden: false,
        detailWidth: 0,
        center: 904,
      });
    });

    it("사용자가 사이드바를 접었는지는 보지 않는다", () => {
      expect(fitPanels({ ...timeline, available: IN_NARROWEST_WINDOW, isSidebarCollapsed: true })).toEqual(
        fitPanels({ ...timeline, available: IN_NARROWEST_WINDOW }),
      );
    });
  });

  it("사용자가 접은 사이드바는 좁아서 숨긴 것으로 치지 않는다", () => {
    expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW, isSidebarCollapsed: true })).toEqual({
      isTooNarrowForSidebar: false,
      isSidebarHidden: false,
      detailWidth: 360,
      center: 544,
    });
  });
});

describe("상세 패널 손잡이 끌기 (dragDetail)", () => {
  const narrowest = { available: IN_NARROWEST_WINDOW, sidebar: 272 };
  const shrunk = { chosen: 500, shown: 332, isSidebarReopened: false };
  const besideSidebar = { chosen: 360, shown: 332, isSidebarReopened: true };

  it("보이는 폭에서부터 넓히고, 가운데 칸을 440까지만 내준다", () => {
    expect(dragDetail({ ...narrowest, from: shrunk, delta: 60 })).toMatchObject({ chosen: 392, isWidened: true });
    expect(dragDetail({ ...narrowest, from: shrunk, delta: 300 })).toMatchObject({ chosen: 464, isWidened: true });
  });

  it("보이는 폭이 바뀌지 않으면 고른 폭을 잃지 않는다: 제자리, 5px 미만의 흔들림, 최소 폭에서 더 좁히기", () => {
    for (const delta of [0, 4, -4, -60])
      expect(dragDetail({ ...narrowest, from: shrunk, delta })).toMatchObject({ chosen: 500, isWidened: false });
  });

  it("잃을 것이 없으면 1px부터 따라간다", () => {
    const from = { chosen: 360, shown: 360, isSidebarReopened: false };
    expect(dragDetail({ ...narrowest, available: IN_DEFAULT_WINDOW, from, delta: 1 }).chosen).toBe(361);
  });

  it("다시 연 사이드바를 두고 기본 폭(360)이 안 되면 넓힐 때만 사이드바를 숨긴다", () => {
    expect(dragDetail({ ...narrowest, from: besideSidebar, delta: 60 })).toEqual({
      chosen: 392,
      isWidened: true,
      isSidebarReopened: false,
    });
    for (const delta of [0, 4, -60])
      expect(dragDetail({ ...narrowest, from: besideSidebar, delta })).toEqual({
        chosen: 360,
        isWidened: false,
        isSidebarReopened: true,
      });
  });

  it("다시 연 사이드바를 두고도 기본 폭이 되면 사이드바를 두고 남은 자리까지만 넓힌다", () => {
    const from = { chosen: 560, shown: 552, isSidebarReopened: true };
    expect(dragDetail({ ...narrowest, available: IN_DEFAULT_WINDOW, from, delta: 50 })).toEqual({
      chosen: 560,
      isWidened: false,
      isSidebarReopened: true,
    });
  });
});
