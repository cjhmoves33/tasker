import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type Data, dataProblem, daysBetween, weekdayOf } from "../../src/shared/domain";
import type { TaskerApi } from "../../src/shared/ipc";

async function loadOn(today: string): Promise<Data> {
  vi.setSystemTime(`${today}T10:00:00`);
  const page: { tasker?: TaskerApi } = {};
  vi.stubGlobal("window", page);
  await import("./fakeTasker");
  const result = await page.tasker?.load();
  if (!result?.ok) throw new Error("표본 데이터를 받지 못했다");
  return result.value;
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("몇 달 뒤에 띄워도 표본의 날짜가 오늘 근처이고, 반복 할 일은 제 요일에 있다", async () => {
  const data = await loadOn("2027-04-07");
  expect(dataProblem(data)).toBeNull();
  const weekly = data.tasks.find((task) => task.title === "주간 보고 작성");
  expect(Math.abs(daysBetween(weekly?.scheduled ?? "", "2027-04-07"))).toBeLessThanOrEqual(7);
  expect(weekly?.recurrence).toMatchObject({ weekdays: [weekdayOf(weekly?.scheduled ?? "")] });
});
