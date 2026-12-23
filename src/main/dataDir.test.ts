import { describe, expect, it } from "vitest";
import { dataDirFor } from "./dataDir";

const appData = "/Users/me/Library/Application Support";
const userData = `${appData}/Tasker`;

describe("데이터 보관 폴더", () => {
  it("설치본은 앱의 기본 폴더를 쓴다", () => {
    expect(dataDirFor({ isPackaged: true, given: undefined, userData, appData })).toBe(userData);
  });

  it("설치하지 않은 앱은 폴더를 정하지 않으면 설치본과 다른 폴더를 써서, 어떻게 켜도 실제 데이터를 건드리지 않는다", () => {
    const devDir = `${appData}/Tasker-dev`;
    expect(dataDirFor({ isPackaged: false, given: undefined, userData, appData })).toBe(devDir);
    expect(dataDirFor({ isPackaged: false, given: "", userData, appData })).toBe(devDir);
  });

  it("파일 경로로 켜 Electron이 앱 이름을 모를 때도 같은 폴더를 쓴다", () => {
    expect(dataDirFor({ isPackaged: false, given: undefined, userData: `${appData}/Electron`, appData })).toBe(
      `${appData}/Tasker-dev`,
    );
  });

  it("설치하지 않은 앱은 정해 준 폴더를 쓴다", () => {
    expect(dataDirFor({ isPackaged: false, given: "/tmp/x", userData, appData })).toBe("/tmp/x");
  });
});
