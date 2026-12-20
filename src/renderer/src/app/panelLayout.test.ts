import { describe, expect, it } from "vitest";
import { CENTER_VIEWS, dragDetail, dragSidebar, fitPanels, fitsWithoutWidening, timelineNames } from "./panelLayout";

const base = {
  view: "checklist" as const,
  sidebar: 272,
  isSidebarCollapsed: false,
  openDetailWidth: 360,
  isDetailWidenedWhileNarrow: false,
};
const closed = { ...base, openDetailWidth: null };

describe("창 폭에 따른 배치 (fitPanels)", () => {
  it("기본 창(1320)에서는 어느 뷰든 사이드바와 상세 패널을 고른 폭 그대로 둔다", () => {
    for (const view of ["checklist", "calendar"] as const)
      expect(fitPanels({ ...base, view, windowWidth: 1320 })).toMatchObject({
        sidebarWidth: 272,
        detailWidth: 360,
        visibleCenter: 632,
        center: 632,
      });
  });

  it("중앙 뷰를 384로 지키려고 상세 패널을 332까지, 그다음 사이드바를 200까지 줄인다", () => {
    const at = (windowWidth: number) => fitPanels({ ...base, windowWidth });
    expect(at(1072)).toMatchObject({ sidebarWidth: 272, detailWidth: 360, center: 384 });
    expect(at(1044)).toMatchObject({ sidebarWidth: 272, detailWidth: 332, center: 384 });
    expect(at(972)).toMatchObject({ sidebarWidth: 200, detailWidth: 332, center: 384, visibleCenter: 384 });
  });

  it("972보다 좁으면 중앙 뷰를 384로 둔 채 모자란 만큼만 상세 패널이 겹친다", () => {
    expect(fitPanels({ ...base, windowWidth: 972 }).detailOverlapsCenter).toBe(false);
    expect(fitPanels({ ...base, windowWidth: 960 })).toMatchObject({
      detailOverlapsCenter: true,
      center: 384,
      visibleCenter: 372,
    });
    expect(fitPanels({ ...base, windowWidth: 800 })).toMatchObject({
      detailCoversCenter: false,
      sidebarWidth: 200,
      detailWidth: 332,
      center: 384,
      visibleCenter: 212,
    });
  });

  it("800보다 좁으면 상세 패널이 중앙 뷰를 다 덮고, 사이드바는 그대로 있다", () => {
    const covered = fitPanels({ ...base, windowWidth: 799 });
    expect(covered).toMatchObject({ detailCoversCenter: true, detailOverlapsCenter: false, visibleCenter: 0 });
    expect(covered.sidebarWidth).toBe(fitPanels({ ...closed, windowWidth: 799 }).sidebarWidth);
    const sidebarHandleLine = 1;
    expect(covered.sidebarWidth + sidebarHandleLine + covered.detailWidth).toBe(799 - 56);
  });

  it("사이드바는 640까지 남고, 그보다 좁으면 숨는다", () => {
    expect(fitPanels({ ...closed, windowWidth: 640 })).toMatchObject({ sidebarWidth: 200, center: 384 });
    expect(fitPanels({ ...closed, windowWidth: 639 })).toMatchObject({
      isTooNarrowForSidebar: true,
      sidebarWidth: 0,
      center: 583,
    });
  });

  it("아이콘 바는 440까지 왼쪽에 있고, 그보다 좁으면 아래로 간다", () => {
    expect(fitPanels({ ...closed, windowWidth: 440 })).toMatchObject({ isIconBarAtBottom: false, center: 384 });
    expect(fitPanels({ ...closed, windowWidth: 439 })).toMatchObject({ isIconBarAtBottom: true, center: 439 });
    expect(fitPanels({ ...base, windowWidth: 360 })).toMatchObject({ detailWidth: 360, visibleCenter: 0 });
  });

  it("배치가 바뀌는 창 폭은 뷰가 달라도 같다", () => {
    for (const windowWidth of [1320, 972, 960, 800, 799, 640, 639, 440, 439, 360]) {
      const [first, ...rest] = CENTER_VIEWS.map((view) => {
        const { isIconBarAtBottom, isTooNarrowForSidebar, detailCoversCenter } = fitPanels({
          ...base,
          view,
          windowWidth,
        });
        return { isIconBarAtBottom, isTooNarrowForSidebar, detailCoversCenter };
      });
      for (const other of rest) expect(other).toEqual(first);
    }
  });

  it("타임라인과 접은 사이드바는 자리를 차지하지 않아, 800까지 상세 패널이 겹치지 않는다", () => {
    const withoutSidebar = { detailWidth: 360, visibleCenter: 384, center: 384, sidebarWidth: 0 };
    expect(fitPanels({ ...base, view: "timeline", windowWidth: 800 })).toMatchObject(withoutSidebar);
    expect(fitPanels({ ...base, isSidebarCollapsed: true, windowWidth: 800 })).toMatchObject(withoutSidebar);
  });

  it("좁은 창에서 직접 넓힌 상세 패널은 중앙 뷰 위로 겹치며 넓어진다", () => {
    const widened = { ...base, openDetailWidth: 500, isDetailWidenedWhileNarrow: true };
    expect(fitPanels({ ...widened, windowWidth: 960 })).toMatchObject({
      detailWidth: 500,
      center: 384,
      visibleCenter: 204,
    });
  });

  it("직접 넓힌 상세 패널이 중앙 뷰를 100도 안 남기면 다 덮은 것처럼 중앙 뷰가 가려진 것으로 본다", () => {
    const widened = { ...base, openDetailWidth: 560, isDetailWidenedWhileNarrow: true };
    expect(fitPanels({ ...widened, windowWidth: 915 })).toMatchObject({ visibleCenter: 99, isCenterHidden: true });
    expect(fitPanels({ ...widened, windowWidth: 916 })).toMatchObject({ visibleCenter: 100, isCenterHidden: false });
    expect(fitPanels({ ...base, windowWidth: 800 }).isCenterHidden).toBe(false);
    expect(fitPanels({ ...base, windowWidth: 799 }).isCenterHidden).toBe(true);
  });

  it("직접 넓힌 상세 패널이 겹친 동안에는 사이드바를 끌 자리를 상세 패널의 폭만큼 뺀다", () => {
    const at1100 = { ...base, windowWidth: 1100, openDetailWidth: 500 };
    expect(fitPanels({ ...at1100, isDetailWidenedWhileNarrow: true })).toMatchObject({
      sidebarWidth: 272,
      sidebarDragRoom: 200,
    });
    expect(fitPanels(at1100).sidebarDragRoom).toBe(328);
  });

  it("넓힌 상세 패널은 사이드바를 접거나 다 덮는 폭을 지나는 것으로는 풀리지 않고, 창이 넓어져야 풀린다", () => {
    const widened = { ...base, openDetailWidth: 440, isDetailWidenedWhileNarrow: true };
    expect(fitsWithoutWidening({ ...widened, windowWidth: 960, isSidebarCollapsed: true })).toBe(false);
    expect(fitsWithoutWidening({ ...widened, windowWidth: 769 })).toBe(false);
    expect(fitsWithoutWidening({ ...widened, windowWidth: 1151 })).toBe(false);
    expect(fitsWithoutWidening({ ...widened, windowWidth: 1152 })).toBe(true);
  });
});

describe("손잡이 끌기", () => {
  const shrunk = { chosen: 500, shown: 332 };

  it("상세 패널은 보이는 폭에서부터 넓어지고, 560이나 중앙 뷰의 끝에서 멈춘다", () => {
    expect(dragDetail({ room: 704, from: shrunk, delta: 60 })).toEqual({ chosen: 392, isResized: true });
    expect(dragDetail({ room: 704, from: shrunk, delta: 400 })).toEqual({ chosen: 560, isResized: true });
    expect(dragDetail({ room: 544, from: shrunk, delta: 400 })).toEqual({ chosen: 544, isResized: true });
  });

  it("보이는 폭이 바뀌지 않으면 고른 폭을 잃지 않는다: 제자리, 5px 미만의 흔들림, 최소 폭에서 더 좁히기", () => {
    for (const delta of [0, 4, -4, -60])
      expect(dragDetail({ room: 704, from: shrunk, delta })).toEqual({ chosen: 500, isResized: false });
  });

  it("잃을 것이 없으면 1px부터 따라간다", () => {
    expect(dragDetail({ room: 992, from: { chosen: 360, shown: 360 }, delta: 1 }).chosen).toBe(361);
  });

  it("사이드바는 중앙 뷰가 384가 되면 멈추고, 멈춘 채로는 고른 폭을 잃지 않는다", () => {
    expect(dragSidebar({ room: 300, from: { chosen: 272, shown: 272 }, delta: 90 })).toBe(300);
    expect(dragSidebar({ room: 200, from: { chosen: 272, shown: 200 }, delta: 90 })).toBe(272);
    expect(dragSidebar({ room: 220, from: { chosen: 272, shown: 220 }, delta: -10 })).toBe(210);
  });

  it("최소 폭으로 줄어든 사이드바를 더 좁혀도 고른 폭을 잃지 않고, 끝까지 끌면 접힌다", () => {
    const shrunkSidebar = { chosen: 272, shown: 200 };
    for (const delta of [-10, -60, -159]) expect(dragSidebar({ room: 200, from: shrunkSidebar, delta })).toBe(272);
    expect(dragSidebar({ room: 200, from: shrunkSidebar, delta: -170 })).toBeLessThan(40);
  });

  it("접은 사이드바를 좁은 창에서 펴도 한도에 막힌 것이면 고른 폭을 지키고, 한도 안에서 멈추면 그 폭이 된다", () => {
    const collapsed = { chosen: 272, shown: 0 };
    expect(dragSidebar({ room: 200, from: collapsed, delta: 272 })).toBe(272);
    expect(dragSidebar({ room: 400, from: collapsed, delta: 240 })).toBe(240);
  });
});

describe("타임라인의 이름 칸 (timelineNames)", () => {
  it("날짜 2주를 지키면서 320에서 200까지 줄어든다", () => {
    expect([1000, 768, 700, 648, 384].map((center) => timelineNames(center).width)).toEqual([320, 320, 252, 200, 200]);
  });

  it("이름 칸이 좁으면 밀린 할 일을 점으로만 보인다", () => {
    expect([768, 708, 707, 384].map((center) => timelineNames(center).isStatusAsDot)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });
});
