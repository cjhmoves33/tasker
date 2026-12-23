import { describe, expect, it } from "vitest";
import { dataDirFor } from "./dataDir";

const userData = "/Users/me/Library/Application Support/Tasker";

describe("데이터 보관 폴더", () => {
  it("설치본은 앱의 기본 폴더를 쓴다", () => {
    expect(dataDirFor({ isPackaged: true, given: undefined, userData })).toBe(userData);
  });

  it("설치하지 않은 앱은 폴더를 정하지 않으면 설치본과 다른 폴더를 써서, 어떻게 켜도 실제 데이터를 건드리지 않는다", () => {
    const devDir = "/Users/me/Library/Application Support/Tasker-dev";
    expect(dataDirFor({ isPackaged: false, given: undefined, userData })).toBe(devDir);
    expect(dataDirFor({ isPackaged: false, given: "", userData })).toBe(devDir);
  });

  it("설치하지 않은 앱은 정해 준 폴더를 쓴다", () => {
    expect(dataDirFor({ isPackaged: false, given: "/tmp/x", userData })).toBe("/tmp/x");
  });
});
