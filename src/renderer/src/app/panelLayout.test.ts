import { describe, expect, it } from "vitest";
import { fitPanels } from "./panelLayout";

// 960px 창: 왼쪽 막대 56을 빼고 904. 1320px(기본): 1264
const base = { view: "checklist" as const, sidebar: 272, isSidebarCollapsed: false, isSidebarKept: false, detail: 360 };

describe("좁은 창의 틀 (fitPanels)", () => {
  it("기본 폭에서는 사이드바와 상세 패널을 고른 폭 그대로 둔다", () => {
    expect(fitPanels({ ...base, available: 1264 })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 360,
      center: 632,
    });
  });

  it("960px 창에서 상세 패널을 열면 사이드바를 숨겨 가운데 칸을 넓힌다", () => {
    expect(fitPanels({ ...base, available: 904 })).toEqual({
      isSqueezed: true,
      isSidebarHidden: true,
      detailWidth: 360,
      center: 544,
    });
  });

  it("상세 패널이 닫혀 있으면 960px 창에서도 사이드바를 둔다", () => {
    expect(fitPanels({ ...base, available: 904, detail: null })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 0,
      center: 632,
    });
  });

  it("캘린더는 상세 패널을 열면 하루 칸 100px(가운데 칸 732)을 지키려고 사이드바를 숨긴다", () => {
    expect(fitPanels({ ...base, view: "calendar", available: 1264 })).toEqual({
      isSqueezed: true,
      isSidebarHidden: true,
      detailWidth: 360,
      center: 904,
    });
    expect(fitPanels({ ...base, view: "calendar", available: 1100 })).toEqual({
      isSqueezed: true,
      isSidebarHidden: true,
      detailWidth: 360,
      center: 740,
    });
  });

  it("캘린더도 상세 패널이 닫혀 있고 넉넉하면 사이드바를 둔다", () => {
    expect(fitPanels({ ...base, view: "calendar", available: 1264, detail: null }).isSidebarHidden).toBe(false);
  });

  it("상세 패널은 최소 폭(300) 아래로 줄이지 않는다: 960px 창의 캘린더는 가운데 칸 604", () => {
    expect(fitPanels({ ...base, view: "calendar", available: 904 })).toEqual({
      isSqueezed: true,
      isSidebarHidden: true,
      detailWidth: 300,
      center: 604,
    });
  });

  it("숨긴 사이드바를 사용자가 다시 열면 두고, 상세 패널이 최소 폭까지 내준다", () => {
    expect(fitPanels({ ...base, available: 904, isSidebarKept: true })).toEqual({
      isSqueezed: true,
      isSidebarHidden: false,
      detailWidth: 300,
      center: 332,
    });
  });

  it("타임라인은 사이드바가 없다. 업무 이름 칸과 2주(가운데 칸 688)를 지키려고 상세 패널만 최소 폭까지 줄인다", () => {
    // 1320px: 1264 − 360 = 904라 그대로 둔다
    expect(fitPanels({ ...base, view: "timeline", available: 1264 })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 360,
      center: 904,
    });
    // 960px: 904 − 360 = 544 < 688 → 상세 패널을 최소 폭(300)으로, 가운데 칸 604
    expect(fitPanels({ ...base, view: "timeline", available: 904 })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 300,
      center: 604,
    });
    // 상세 패널이 닫혀 있으면 가운데 칸이 전부다. 사용자가 사이드바를 접었는지는 보지 않는다
    expect(fitPanels({ ...base, view: "timeline", available: 904, detail: null })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 0,
      center: 904,
    });
    expect(fitPanels({ ...base, view: "timeline", available: 904, isSidebarCollapsed: true })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 300,
      center: 604,
    });
  });

  it("사용자가 접은 사이드바는 좁아서 숨긴 것으로 치지 않는다", () => {
    expect(fitPanels({ ...base, available: 904, isSidebarCollapsed: true })).toEqual({
      isSqueezed: false,
      isSidebarHidden: false,
      detailWidth: 360,
      center: 544,
    });
  });
});
