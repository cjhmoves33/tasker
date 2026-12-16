import { describe, expect, it } from "vitest";
import { fitPanels } from "./panelLayout";

const LEFT_RAIL = 56;
const IN_DEFAULT_WINDOW = 1320 - LEFT_RAIL;
const IN_NARROWEST_WINDOW = 960 - LEFT_RAIL;

const base = {
  view: "checklist" as const,
  sidebar: 272,
  openDetailWidth: 360,
};

describe("좁은 창의 틀 (fitPanels)", () => {
  it("기본 폭에서는 사이드바와 상세 패널을 고른 폭 그대로 둔다", () => {
    expect(fitPanels({ ...base, available: IN_DEFAULT_WINDOW })).toMatchObject({
      isSidebarShown: true,
      detailWidth: 360,
      center: 632,
    });
  });

  it("960px 창에서 상세 패널을 열면 사이드바를 숨겨 가운데 칸을 넓힌다", () => {
    expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW })).toMatchObject({
      isSidebarShown: false,
      detailWidth: 360,
      center: 544,
    });
  });

  it("상세 패널이 닫혀 있으면 960px 창에서도 사이드바를 둔다", () => {
    expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW, openDetailWidth: null })).toMatchObject({
      isSidebarShown: true,
      detailWidth: 0,
      center: 632,
    });
  });

  it("캘린더는 상세 패널을 열면 하루 칸 100px(가운데 칸 732)을 지키려고 사이드바를 숨긴다", () => {
    expect(fitPanels({ ...base, view: "calendar", available: IN_DEFAULT_WINDOW })).toMatchObject({
      isSidebarShown: false,
      detailWidth: 360,
      center: 904,
    });
    expect(fitPanels({ ...base, view: "calendar", available: 1100 })).toMatchObject({
      isSidebarShown: false,
      detailWidth: 360,
      center: 740,
    });
  });

  describe("캘린더에서 상세 패널이 닫혀 있으면 사이드바(리스트를 켜고 끄는 유일한 곳)를 늘 둔다", () => {
    const calendar = { ...base, view: "calendar" as const, openDetailWidth: null };

    it("960px 창에서는 하루 칸이 100px보다 좁아져도 사이드바를 둔다", () => {
      expect(fitPanels({ ...calendar, available: IN_NARROWEST_WINDOW })).toMatchObject({
        isSidebarShown: true,
        sidebarWidth: 272,
        center: 632,
      });
    });

    it("기본 폭보다 넓혀 둔 사이드바는 남은 자리나 기본 폭까지만 줄여 그리고, 고른 폭이 줄지 않게 최대 폭은 420으로 둔다", () => {
      const widened = { ...calendar, sidebar: 420 };
      expect(fitPanels({ ...widened, available: 1094 })).toMatchObject({ sidebarWidth: 362, sidebarMax: 420 });
      expect(fitPanels({ ...widened, available: IN_NARROWEST_WINDOW })).toMatchObject({
        sidebarWidth: 272,
        sidebarMax: 420,
      });
    });

    it("기본 폭보다 좁혀 둔 사이드바는 그대로 두고, 끌어도 기본 폭까지만 넓어진다", () => {
      expect(fitPanels({ ...calendar, sidebar: 220, available: IN_NARROWEST_WINDOW })).toMatchObject({
        sidebarWidth: 220,
        sidebarMax: 272,
      });
    });
  });

  it("상세 패널은 최소 폭(332) 아래로 줄이지 않는다: 960px 창의 캘린더는 가운데 칸 572", () => {
    expect(fitPanels({ ...base, view: "calendar", available: IN_NARROWEST_WINDOW })).toMatchObject({
      isSidebarShown: false,
      detailWidth: 332,
      center: 572,
    });
  });

  describe("사이드바를 끌 수 있는 최대 폭 (sidebarMax)", () => {
    const narrow = { ...base, available: 1094 };

    it("넉넉하면 420까지 넓힌다", () => {
      expect(fitPanels({ ...base, available: IN_DEFAULT_WINDOW }).sidebarMax).toBe(420);
    });

    it("좁으면 남은 자리까지만 넓혀, 끌다가 사이드바가 사라지고 되돌릴 수 없게 되지 않는다", () => {
      const { sidebarMax } = fitPanels(narrow);
      expect(sidebarMax).toBe(294);
      expect(fitPanels({ ...narrow, sidebar: sidebarMax })).toMatchObject({ isSidebarShown: true, center: 440 });
    });

    it("숨은 동안에는 420으로 두어, 고른 폭이 줄지 않고 다시 보일 때 그대로다", () => {
      expect(fitPanels({ ...base, available: IN_NARROWEST_WINDOW })).toMatchObject({
        isSidebarShown: false,
        sidebarMax: 420,
      });
    });
  });

  describe("타임라인은 사이드바가 없다", () => {
    const timeline = { ...base, view: "timeline" as const };

    it("기본 창에서는 상세 패널을 고른 폭 그대로 둔다", () => {
      expect(fitPanels({ ...timeline, available: IN_DEFAULT_WINDOW })).toMatchObject({
        isSidebarShown: false,
        detailWidth: 360,
        center: 904,
      });
    });

    it("업무 이름 칸과 2주(가운데 칸 688)를 지키려고 상세 패널만 최소 폭까지 줄인다", () => {
      expect(fitPanels({ ...timeline, available: IN_NARROWEST_WINDOW })).toMatchObject({
        isSidebarShown: false,
        detailWidth: 332,
        center: 572,
      });
    });

    it("상세 패널이 닫혀 있으면 가운데 칸이 전부다", () => {
      expect(fitPanels({ ...timeline, available: IN_NARROWEST_WINDOW, openDetailWidth: null })).toMatchObject({
        isSidebarShown: false,
        detailWidth: 0,
        center: 904,
      });
    });
  });
});
