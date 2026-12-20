import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

function imagesIn(icns) {
  const images = new Map();
  for (let at = 8; at < icns.length; at += icns.readUInt32BE(at + 4)) {
    images.set(icns.toString("latin1", at, at + 4), icns.subarray(at + 8, at + icns.readUInt32BE(at + 4)));
  }
  return images;
}

function alphasOf(png) {
  const size = png.readUInt32BE(16);
  const start = png.indexOf("IDAT") + 4;
  const rows = inflateSync(png.subarray(start, start + png.readUInt32BE(start - 8)));
  return Array.from(
    { length: size * size },
    (_, i) => rows[Math.floor(i / size) * (size * 4 + 1) + (i % size) * 4 + 4],
  );
}

const images = imagesIn(readFileSync(new URL("../build/icon.icns", import.meta.url)));

describe("앱 아이콘 파일", () => {
  // https://github.com/cjhmoves33/tasker/issues/101#issuecomment-7878821879
  it("16px과 32px의 1배율 자리를 비운다. 채우면 레티나가 아닌 화면에서 깨진 그림이나 회색 틀이 나온다", () => {
    const oneX = ["icp4", "icp5", "ic04", "ic05", "is32", "il32"];
    expect(oneX.filter((type) => images.has(type))).toEqual([]);
  });

  // https://github.com/cjhmoves33/tasker/issues/101#issuecomment-7878955304
  it("가장 큰 그림의 모서리를 매끈하게 깎는다. 픽셀 계단이 보이면 크게 볼 때 회색 틀에 들어간다", () => {
    const halfClear = alphasOf(images.get("ic10")).filter((alpha) => alpha > 0 && alpha < 255);
    expect(halfClear.length).toBeGreaterThan(0);
  });
});
