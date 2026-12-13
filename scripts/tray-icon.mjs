#!/usr/bin/env node
// 메뉴 막대 아이콘 이미지(템플릿 이미지)를 만든다: resources/trayTemplate.png(16×16), resources/trayTemplate@2x.png(32×32).
// 사용: node scripts/tray-icon.mjs  (만든 PNG는 커밋해 둔다. 빌드할 때 다시 만들지 않는다)
//
// - 모양은 앱 왼쪽 막대의 체크리스트 아이콘(lucide `list-checks`, ISC 라이선스)의 선 다섯 개를 그대로 빌렸다.
// - 템플릿 이미지는 검정과 투명(알파)만 쓴다. macOS가 메뉴 막대의 라이트·다크에 맞춰 색을 입힌다.
//   파일 이름이 Template으로 끝나야 Electron이 템플릿으로 읽고, @2x 파일은 같은 이름 옆에 두면 함께 읽는다.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const VIEWBOX = 24;
const STROKE = 2.25;
const POLYLINES = [
  [
    [13, 5],
    [21, 5],
  ],
  [
    [13, 12],
    [21, 12],
  ],
  [
    [13, 19],
    [21, 19],
  ],
  [
    [3, 17],
    [5, 19],
    [9, 15],
  ],
  [
    [3, 7],
    [5, 9],
    [9, 5],
  ],
];
const SEGMENTS = POLYLINES.flatMap((line) => line.slice(1).map((end, i) => [line[i], end]));
const SAMPLES = 8;

function distanceToSegment([px, py], [[ax, ay], [bx, by]]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function render(size) {
  const scale = size / VIEWBOX;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const point = [(x + (sx + 0.5) / SAMPLES) / scale, (y + (sy + 0.5) / SAMPLES) / scale];
          if (SEGMENTS.some((s) => distanceToSegment(point, s) <= STROKE / 2)) inside++;
        }
      }
      pixels[(y * size + x) * 4 + 3] = Math.round((255 * inside) / (SAMPLES * SAMPLES));
    }
  }
  return pixels;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, pixels, dpi) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 비트 깊이 8, RGBA, 압축·필터·인터레이스 기본
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); // 줄마다 필터 0
  const phys = Buffer.alloc(9);
  const perMeter = Math.round(dpi / 0.0254);
  phys.writeUInt32BE(perMeter, 0);
  phys.writeUInt32BE(perMeter, 4);
  phys[8] = 1; // 단위: 미터
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("pHYs", phys),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "resources");
// dpi는 Electron 문서가 권하는 1x 72, 2x 144
for (const [name, size, dpi] of [
  ["trayTemplate.png", 16, 72],
  ["trayTemplate@2x.png", 32, 144],
]) {
  writeFileSync(join(out, name), png(size, render(size), dpi));
  console.log(join(out, name));
}
