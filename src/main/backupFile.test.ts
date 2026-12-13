import { describe, expect, it } from "vitest";
import { backupFileName } from "./backupFile";

describe("내보내기 저장 창의 기본 파일 이름", () => {
  it("'Tasker 백업 <날짜>.json'이다", () => {
    expect(backupFileName(new Date(2026, 11, 13, 10, 0))).toBe("Tasker 백업 2026-12-13.json");
  });

  it("날짜는 이 맥의 날짜다. 자정을 막 넘긴 시각에도 UTC의 어제가 아니라 오늘 날짜다", () => {
    // 한국(UTC+9) 12월 14일 00:30은 UTC로 12월 13일 15:30이다(CI도 TZ=Asia/Seoul로 돈다)
    expect(backupFileName(new Date(2026, 11, 14, 0, 30))).toBe("Tasker 백업 2026-12-14.json");
  });
});
