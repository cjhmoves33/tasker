#!/usr/bin/env node
// 빌드한 앱(out/)을 화면에 띄우지 않고(TASKER_HIDDEN=1) 켜서, Chrome DevTools Protocol로 실제 키보드·마우스 입력을 보내고 증거를 남긴다.
// 인자 없이 실행하면 설정과 단계를 보인다(USAGE).
// 데이터는 증거 폴더 안 data/에 표본을 복사해 쓴다. 실제 데이터 폴더(~/Library/Application Support/Tasker)는 건드리지 않는다.
import ELECTRON from "electron";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { stopInSandbox } from "./sandbox.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const STEP_TIMEOUT_MS = 10_000;
const APP_START_TIMEOUT_MS = 15_000;
const POLL_MS = 100;
const REPAINT_MS = 150;
const RELAYOUT_MS = 300;
const LATE_ERRORS_AND_SAVE_MS = 400;
const MOVE_PARTS = 8;
const SEED_TODAY = "2026-12-13T10:00";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 설정은 --이름=값 인자로만 받는다. 명령이 늘 node …/driver.mjs로 시작해야 샌드박스 예외
// (.claude/settings.json의 sandbox.excludedCommands)와 맞는다. Electron은 샌드박스 안에서 뜨지 못한다
const APP_ENV_OPTIONS = {
  state: "TASKER_STATE",
  theme: "TASKER_THEME",
  "login-item": "TASKER_LOGIN_ITEM",
  "file-dialog": "TASKER_FILE_DIALOG",
};
const OPTION_VALUES = {
  seed: "<표본 데이터 경로, 기본 scripts/capture/seed.json>",
  today: `<화면의 지금, 기본 ${SEED_TODAY}. 메인 프로세스(메뉴 막대 아이콘, 저장 파일의 시각)는 실제 시계다>`,
  state: `<첫 화면, '{"view":"calendar"}'처럼 view만 읽는다>`,
  theme: "dark|light",
  "login-item":
    "enabled|requires-approval|not-registered|not-found (자동 실행을 켰을 때 OS가 돌려줄 상태, 기본 enabled)",
  "file-dialog": "<맥 저장·열기 창에서 고른 것으로 볼 경로. 상대 경로는 증거 폴더에서 센다. 빈 값이면 취소>",
};

const MODIFIERS = {
  Alt: { bit: 1, code: "AltLeft", key: "Alt", windowsVirtualKeyCode: 18 },
  Control: { bit: 2, code: "ControlLeft", key: "Control", windowsVirtualKeyCode: 17 },
  Meta: { bit: 4, code: "MetaLeft", key: "Meta", windowsVirtualKeyCode: 91 },
  Shift: { bit: 8, code: "ShiftLeft", key: "Shift", windowsVirtualKeyCode: 16 },
};
const NAMED_KEYS = {
  Enter: { key: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Escape: { key: "Escape", windowsVirtualKeyCode: 27 },
  Tab: { key: "Tab", windowsVirtualKeyCode: 9 },
  Space: { key: " ", windowsVirtualKeyCode: 32, text: " " },
  Backspace: { key: "Backspace", windowsVirtualKeyCode: 8 },
  Delete: { key: "Delete", windowsVirtualKeyCode: 46 },
  ArrowLeft: { key: "ArrowLeft", windowsVirtualKeyCode: 37 },
  ArrowUp: { key: "ArrowUp", windowsVirtualKeyCode: 38 },
  ArrowRight: { key: "ArrowRight", windowsVirtualKeyCode: 39 },
  ArrowDown: { key: "ArrowDown", windowsVirtualKeyCode: 40 },
};

const FIND_TEXT = `(text) => {
  const norm = (s) => s.replace(/\\s+/g, ' ').trim()
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const all = [...document.querySelectorAll('body *')].filter((el) => norm(el.textContent ?? '') === text && visible(el))
  return all.find((el) => ![...el.children].some((c) => all.includes(c))) ?? null
}`;

const FIND_LABEL = `(text) => {
  const norm = (s) => (s ?? '').replace(/\\s+/g, ' ').trim()
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const named = (el) => norm(el.getAttribute('aria-label')) === text || [...(el.labels ?? [])].some((l) => norm(l.innerText) === text) || (el.matches('button, [role=button], [role=menuitem], [role=tab], [role=radio]') && norm(el.innerText) === text)
  return [...document.querySelectorAll('input, textarea, select, button, [role]')].find((el) => named(el) && visible(el)) ?? null
}`;

// macOS에서는 편집 단축키를 앱이 아니라 OS가 명령으로 바꿔 보낸다. DevTools로 보낼 때는 그 명령을 함께 적어야 한다
const EDIT_COMMANDS = { "Meta+KeyA": ["selectAll"] };

const STEPS = {
  shot: {
    example: "shot:처음",
    does: "증거 폴더에 <이름>.png를 찍는다. 대화상자는 열리는 동안 반투명하니 연 뒤 wait:800을 두고 찍는다",
    run: (name) => shoot(name),
  },
  wait: { example: "wait:500", does: "밀리초만큼 기다린다", run: (ms) => wait(Number(ms)) },
  "wait-for": {
    example: 'wait-for:document.querySelector("dialog[open]")',
    does: "화면에서 JS 식이 참이 될 때까지 기다린다(10초)",
    run: (expr) => waitUntil(expr),
  },
  see: {
    example: "see:오늘",
    does: "화면 글자에 나타날 때까지 기다린다(10초)",
    run: (text) => waitUntil(`document.body.innerText.includes(${JSON.stringify(text)})`),
  },
  "not-see": {
    example: "not-see:불러오지 못했습니다",
    does: "지금 화면 글자에 없어야 한다",
    run: (text) => check(`!document.body.innerText.includes(${JSON.stringify(text)})`),
  },
  check: { example: 'check:document.title === "Tasker"', does: "지금 참이어야 한다", run: (expr) => check(expr) },
  eval: {
    example: "eval:document.activeElement?.tagName",
    does: "값을 기록만 한다",
    run: async (expr) => JSON.stringify(await evaluate(expr)),
  },
  data: {
    example: 'data:d.tasks.filter((t) => t.title === "리뷰").length === 1',
    does: "저장된 data.json을 d로 받아 참이 될 때까지 기다린다(300ms 묶음 저장)",
    run: (expr) => checkSaved(expr),
  },
  main: {
    example: 'main:require("node:fs").existsSync(process.env.TASKER_FILE_DIALOG)',
    does: "메인 프로세스(Node)에서 지금 참이어야 한다. 배열처럼 늘 참인 값 대신 .some()처럼 참·거짓으로 끝낸다. require, process.env.TASKER_DATA_DIR, 확인용 손잡이 taskerDev(메뉴 막대 아이콘의 메뉴, 자동 실행 흉내)를 쓴다",
    run: async (expr) => {
      const value = await mainEvaluate(expr);
      if (!value) throw new Error(`메인 프로세스에서 참이 아님: ${expr}`);
      return JSON.stringify(value);
    },
  },
  click: {
    example: 'click:input[placeholder^="할 일 추가"]',
    does: "요소의 가운데를 실제 마우스로 누른다. 없거나 꺼져 있거나 덮여 있으면 그렇지 않을 때까지 기다린다(10초)",
    run: (selector) => clickElement(`document.querySelector(${JSON.stringify(selector)})`),
  },
  "click-text": {
    example: "click-text:타임라인",
    does: "글자가 정확히 같은 가장 안쪽의 보이는 요소를 누른다",
    run: (text) => clickElement(`(${FIND_TEXT})(${JSON.stringify(text)})`),
  },
  "click-label": {
    example: "click-label:시각",
    does: "<label> 글자나 aria-label이 같은 입력칸·단추를 누른다",
    run: (text) => clickElement(`(${FIND_LABEL})(${JSON.stringify(text)})`),
  },
  "click-at": { example: "click-at:640,400", does: "좌표를 누른다", run: (xy) => clickAt(point(xy)) },
  hover: {
    example: "hover:.tk-bar",
    does: "마우스를 요소의 가운데로 옮긴다(덮여 있어도). 누른 채 옮기면 끌기다",
    run: (selector) => moveToElement(`document.querySelector(${JSON.stringify(selector)})`),
  },
  "hover-text": {
    example: "hover-text:회의",
    does: "글자가 정확히 같은 요소로 옮긴다",
    run: (text) => moveToElement(`(${FIND_TEXT})(${JSON.stringify(text)})`),
  },
  "hover-js": {
    example: `hover-js:[...document.querySelectorAll('[data-time="10:00:00"]')].at(-1)`,
    does: "JS 식이 돌려준 요소로 옮긴다",
    run: (expr) => moveToElement(`(${expr})`),
  },
  "move-by": { example: "move-by:32,0", does: "지금 자리에서 옮긴다", run: (xy) => moveTo(offset(point(xy))) },
  "mouse-down": { example: "mouse-down", does: "누른다(여러 단계로 끌 때)", run: () => press() },
  "mouse-up": { example: "mouse-up", does: "뗀다", run: () => release() },
  drag: {
    example: "drag:96,0",
    does: "지금 자리에서 눌러 끈다",
    run: async (xy) => {
      await press();
      await moveTo(offset(point(xy)));
      await release();
    },
  },
  wheel: {
    example: "wheel:0,300",
    does: "스크롤한다",
    run: (xy) => sendMouse("mouseWheel", "none", { deltaX: point(xy).x, deltaY: point(xy).y }),
  },
  type: {
    example: "type:내일 오후 3시 리뷰",
    does: "글자를 넣는다. 한글 조합 중이면 그 조합을 이 글자로 끝낸다",
    run: async (text) => {
      await page.send("Input.insertText", { text });
    },
  },
  compose: {
    example: "compose:뷰",
    does: "한글 조합 중인 글자를 둔다. 조합 중 Enter는 compose: → key:Enter → type:(조합을 끝냄) 순서로 흉내 낸다",
    run: async (text) => {
      await page.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    },
  },
  "compose-key": {
    example: "compose-key:할+Enter",
    does: "글자를 조합하던 중에 누른 키. macOS 한글 입력기를 쓰는 Chromium의 순서(229 keydown → 조합 확정 → 진짜 keydown)로 보낸다. Enter, Tab, Shift+Tab",
    run: (textAndCombo) => pressKeysWhileComposing(textAndCombo),
  },
  key: {
    example: "key:Meta+KeyZ",
    does: "Enter, Escape, Tab, Shift+Tab, ArrowDown, Meta+KeyA(전체 선택), Meta+Shift+KeyZ 등. 화면에만 닿아 앱 메뉴의 단축키(⌘, ⌘Q)는 부르지 않는다",
    run: (combo) => pressKeys(combo),
  },
  menu: {
    example: "menu:내보내기…",
    does: "앱 메뉴에서 이름이 같은 항목을 메인 프로세스에서 누른다. role 항목(윈도우 닫기, Tasker 종료 등)은 동작하지 않는다",
    run: (label) => clickMenu(label),
  },
  "menu-bar": {
    example: "menu-bar:빠른 추가…",
    does: '메뉴 막대 아이콘의 메뉴에서 이름이 같거나 " <이름>"으로 끝나는 항목("09:30 팀 모임")을 누른다',
    run: (label) => clickMenuBar(label),
  },
  ai: {
    example: 'ai:add_items { tasks: [{ title: "회의", projectId: d.projects[0].id }] }',
    does: "설정 화면이 보이는 명령으로 연결 프로그램을 띄워 도구를 부른다. 입력은 JS 식이고 저장된 data.json은 d, 바로 앞 답은 last다. 거절되면 실패한다",
    run: async (call) => {
      const { isError, text } = await callAi(call);
      if (isError) throw new Error(`AI 요청이 거절됨: ${text}`);
      return text.slice(0, 300);
    },
  },
  "ai-refused": {
    example: 'ai-refused:delete_items { items: [{ kind: "task", id: "없는 것" }] }',
    does: "ai:와 같지만 거절돼야 한다",
    run: async (call) => {
      const { isError, text } = await callAi(call);
      if (!isError) throw new Error(`AI 요청이 거절되지 않음: ${text.slice(0, 300)}`);
      return text;
    },
  },
  "ai-said": {
    example: "ai-said:last.items.length === 1",
    does: "AI가 받은 바로 앞 답(last, 거절이면 이유 글자)에서 참이어야 한다",
    run: (expr) => {
      if (!runInNewContext(`(${expr})`, { last: lastAiAnswer }))
        throw new Error(`AI가 받은 답에서 참이 아님: ${expr} (${JSON.stringify(lastAiAnswer).slice(0, 500)})`);
    },
  },
  "wait-exit": {
    example: "wait-exit",
    does: "앱이 스스로 종료 코드 0으로 끝나기를 기다린다. 그 뒤에는 data:만 쓴다",
    run: () => waitExit(),
  },
  viewport: {
    example: "viewport:960,600",
    does: "화면 폭과 높이를 흉내 낸다. 창 크기(최소 360×600)는 그대로다",
    run: async (wh) => {
      const { x: width, y: height } = point(wh);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 0, mobile: false });
      await wait(RELAYOUT_MS);
    },
  },
  "bright-under": {
    example: "bright-under:2",
    does: "밝은 픽셀(밝기 200 이상)이 화면의 이 퍼센트 이하여야 한다. 다크 모드의 흰 덩어리를 잡는다",
    run: async (percent) => {
      const bright = await brightShare();
      if (bright > Number(percent)) throw new Error(`밝은 픽셀이 화면의 ${bright}% (한도 ${percent}%)`);
      return `밝은 픽셀 ${bright}%`;
    },
  },
  "text-sizes": {
    example: "text-sizes:12,14,17",
    does: "보이는 글자의 크기(px)가 모두 이 가운데 하나여야 한다. 화면 읽기 프로그램에만 들리게 1px로 숨긴 글자는 보지 않는다",
    run: async (sizes) => {
      const allowed = sizes.split(",").map((size) => `${size}px`);
      const others = (await shownTexts()).filter(({ size }) => !allowed.includes(size));
      if (others.length > 0)
        throw new Error(
          `${sizes}px 밖의 글자: ${others
            .slice(0, 5)
            .map(({ size, text }) => `${size} "${text}"`)
            .join(", ")}`,
        );
    },
  },
};

const USAGE = [
  "사용: node .claude/skills/verify-tasker/driver.mjs <증거 폴더> [--설정=값 ...] [단계 ...]",
  "증거 폴더는 실행마다 비운다. 단계가 없으면 처음.png 한 장만 찍는다.",
  "설정:",
  ...Object.entries(OPTION_VALUES).map(([name, values]) => `  --${name}=${values}`),
  "단계(이름:인자):",
  ...Object.values(STEPS).map((step) => `  ${step.example}\n      ${step.does}`),
].join("\n");

const [outArg, ...restArgs] = process.argv.slice(2);
if (!outArg) fail(USAGE, 2);
const OUT = resolve(outArg);
const given = {};
const stepArgs = [];
for (const arg of restArgs) {
  const m = /^--([a-z-]+)=(.*)$/s.exec(arg);
  if (!m) stepArgs.push(arg);
  else if (Object.hasOwn(OPTION_VALUES, m[1])) given[m[1]] = m[2];
  else fail(`모르는 설정: --${m[1]}\n${USAGE}`, 2);
}
const TODAY = given.today ?? SEED_TODAY;
if (given["file-dialog"]) given["file-dialog"] = resolve(OUT, given["file-dialog"]);

const steps = (stepArgs.length > 0 ? stepArgs : ["shot:처음"]).map((text) => {
  const at = text.indexOf(":");
  const name = at === -1 ? text : text.slice(0, at);
  const arg = at === -1 ? "" : text.slice(at + 1);
  if (!STEPS[name]) fail(`모르는 단계: ${text}\n${USAGE}`, 2);
  return { text, name, arg };
});

stopInSandbox();
assertFreshBuild();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "data"), { recursive: true });
copyFileSync(given.seed ? resolve(given.seed) : join(ROOT, "scripts/capture/seed.json"), join(OUT, "data/data.json"));
const LOG = join(OUT, "run.log");
writeFileSync(LOG, "");

// AI 연결의 소켓은 경로가 103바이트를 넘으면 열리지 않는다. 폴더와 시나리오 이름이 길어도 열리게 앱에는 짧은 링크를 준다
const SHORT_OUT = join(ROOT, `out/v${process.pid}`);
rmSync(SHORT_OUT, { force: true });
symlinkSync(OUT, SHORT_OUT);
process.on("exit", () => rmSync(SHORT_OUT, { force: true }));

const appEnv = { ...process.env, TASKER_HIDDEN: "1", TASKER_DATA_DIR: join(SHORT_OUT, "data") };
for (const [name, envName] of Object.entries(APP_ENV_OPTIONS)) {
  if (given[name] !== undefined) appEnv[envName] = given[name];
}
delete appEnv.ELECTRON_RENDERER_URL;
delete appEnv.ELECTRON_RUN_AS_NODE;

const needsMain = steps.some((step) => ["menu", "menu-bar", "main", "ai", "ai-refused"].includes(step.name));
// macOS는 마우스가 연결됐는지에 따라 스크롤 막대를 보이거나 숨겨 화면의 폭이 달라진다. 이 앱에서만 늘 보이게 한다
const SCROLL_BARS = ["-AppleShowScrollBars", "Always"];
const appArgs = [".", "--remote-debugging-port=0", ...(needsMain ? ["--inspect=0"] : []), ...SCROLL_BARS];
// .bin/electron으로 켜면 멈춘 앱을 강제로 끌 때 중간 실행기만 꺼지고 앱이 남는다
const app = spawn(ELECTRON, appArgs, {
  cwd: ROOT,
  env: appEnv,
  stdio: ["ignore", "pipe", "pipe"],
});
const pageErrors = [];
let devtoolsPort = null;
let mainInspectorUrl = null;
let mainSession = null;
let aiSession = null;
let lastAiAnswer = null;
for (const stream of [app.stdout, app.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    appendFileSync(LOG, chunk.replace(/^/gm, "[app] "));
    devtoolsPort ??= /DevTools listening on ws:\/\/[^:]+:(\d+)\//.exec(chunk)?.[1] ?? null;
    mainInspectorUrl ??= /Debugger listening on (ws:\/\/\S+)/.exec(chunk)?.[1] ?? null;
  });
}

let page;
let mouse = { x: 660, y: 430 };
let buttons = 0;
try {
  await withTimeout(openPage(), "앱 화면 준비", APP_START_TIMEOUT_MS + STEP_TIMEOUT_MS);
  for (const [i, step] of steps.entries()) {
    const result = await withTimeout(STEPS[step.name].run(step.arg), step.text);
    say(`${String(i + 1).padStart(2)}. ok   ${step.text}${result ? `  → ${result}` : ""}`);
  }
  await wait(LATE_ERRORS_AND_SAVE_MS);
  if (pageErrors.length > 0) throw new Error(`화면 오류 ${pageErrors.length}개:\n${pageErrors.join("\n")}`);
  say(`통과. 증거: ${OUT}`);
  await quit();
  rmSync(join(OUT, "data/chromium"), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
} catch (error) {
  say(`실패: ${error instanceof Error ? error.message : String(error)}`);
  // 끝났거나 끝나는 중인 앱은 찍기에 답하지 않을 수 있다. 끝났으면 찍지 않고, 길어도 3초만 기다린다
  if (page && !hasExited()) await Promise.race([shoot("실패").catch(() => {}), wait(3000)]);
  await quit();
  process.exit(1);
}

async function openPage() {
  page = await connect(await pageSocketUrl());
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  // 숨긴 창은 포커스를 받지 못한다. 포커스가 있는 창처럼 보이게 해 :focus-visible, focus 이벤트가 실제처럼 돈다
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await startClockAtToday();
  await waitUntil('document.readyState === "complete" && document.body.innerText.trim().length > 0');
  say(
    `준비됨: ${await evaluate("`${innerWidth}x${innerHeight}, 화면의 지금 ${new Date().toLocaleString('sv')}`")}, 데이터 ${join(OUT, "data")}`,
  );
}

function say(line) {
  console.log(line);
  appendFileSync(LOG, `${line}\n`);
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function assertFreshBuild() {
  const built = join(ROOT, "out/renderer/index.html");
  if (!existsSync(built)) fail("빌드가 없습니다. 먼저 pnpm build를 실행하세요.");
  const newest = (dir) =>
    readdirSync(dir, { withFileTypes: true }).reduce((max, e) => {
      const path = join(dir, e.name);
      return Math.max(max, e.isDirectory() ? newest(path) : statSync(path).mtimeMs);
    }, 0);
  if (newest(join(ROOT, "src")) > statSync(built).mtimeMs)
    fail("src가 마지막 빌드보다 새롭습니다. 먼저 pnpm build를 실행하세요.");
}

async function poll(attempt, onTimeout, limitMs = STEP_TIMEOUT_MS) {
  const start = Date.now();
  for (;;) {
    const value = await attempt();
    if (value) return value;
    if (Date.now() - start > limitMs) throw onTimeout();
    await wait(POLL_MS);
  }
}

function pageSocketUrl() {
  return poll(
    async () => {
      if (hasExited()) throw new Error("앱이 DevTools를 열기 전에 끝났습니다(run.log의 [app] 줄 확인)");
      if (!devtoolsPort) return null;
      const targets = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`, {
        // 멈춘 앱은 답하지 않는다. 끝없이 기다리면 APP_START_TIMEOUT_MS가 듣지 않는다
        signal: AbortSignal.timeout(1000),
      })
        .then((r) => r.json())
        .catch(() => []);
      return targets.find(
        (t) => t.type === "page" && t.url.startsWith("file:") && t.url.includes("/out/renderer/index.html"),
      )?.webSocketDebuggerUrl;
    },
    () => new Error(`${APP_START_TIMEOUT_MS / 1000}초 안에 앱 화면을 찾지 못했습니다`),
    APP_START_TIMEOUT_MS,
  );
}

function connect(url) {
  const ws = new WebSocket(url);
  const pending = new Map();
  let nextId = 1;
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      const error = exceptionText(message.params.exceptionDetails);
      pageErrors.push(error);
      appendFileSync(LOG, `[page-error] ${error}\n`);
    } else if (message.method === "Runtime.consoleAPICalled") {
      const text = message.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
      appendFileSync(LOG, `[console.${message.params.type}] ${text}\n`);
      if (message.params.type === "error") pageErrors.push(text);
    }
  });
  return new Promise((resolveOpen, rejectOpen) => {
    ws.addEventListener("open", () =>
      resolveOpen({
        send: (method, params = {}) =>
          new Promise((resolve, reject) => {
            const id = nextId++;
            pending.set(id, { resolve, reject });
            ws.send(JSON.stringify({ id, method, params }));
          }),
        close: () => ws.close(),
      }),
    );
    ws.addEventListener("error", () => rejectOpen(new Error("DevTools에 연결하지 못했습니다")));
  });
}

function exceptionText(details) {
  return details.exception?.description ?? details.text;
}

async function evaluateIn(session, expression, errorPrefix, extra = {}) {
  const { result, exceptionDetails } = await session.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    ...extra,
  });
  if (exceptionDetails) throw new Error(`${errorPrefix}: ${exceptionText(exceptionDetails)}`);
  return result.value;
}

function evaluate(expression) {
  return evaluateIn(page, expression, "식 오류");
}

async function check(expression) {
  if (!(await evaluate(expression))) throw new Error(`참이 아님: ${expression}`);
}

async function checkSaved(expression) {
  const file = join(OUT, "data/data.json");
  let last;
  await poll(
    async () => {
      try {
        const json = readFileSync(file, "utf8");
        return hasExited()
          ? runInNewContext(`(${expression})`, { d: JSON.parse(json) })
          : await evaluate(`((d) => (${expression}))(${json})`);
      } catch (error) {
        last = error;
        return false;
      }
    },
    () => new Error(`저장된 데이터에서 참이 되지 않음: ${expression}${last ? ` (${last.message})` : ""}`),
  );
}

async function startClockAtToday() {
  const fixed = new Date(TODAY).getTime();
  if (Number.isNaN(fixed)) throw new Error(`TODAY를 날짜로 읽지 못함: ${TODAY}`);
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const RealDate = Date
      const offset = ${fixed} - RealDate.now()
      const now = () => RealDate.now() + offset
      window.Date = new Proxy(RealDate, {
        construct: (target, args, newTarget) => (args.length === 0 ? new target(now()) : Reflect.construct(target, args, newTarget)),
        apply: () => new RealDate(now()).toString(),
        get: (target, prop, receiver) => (prop === 'now' ? now : Reflect.get(target, prop, receiver)),
      })
    })()`,
  });
  // addScriptToEvaluateOnNewDocument는 다음에 여는 문서부터 걸린다
  await page.send("Page.reload");
  await wait(300);
}

async function mainEvaluate(expression) {
  if (!mainSession) {
    const url = await poll(
      () => mainInspectorUrl,
      () => new Error("메인 프로세스의 inspector 주소를 찾지 못했습니다"),
    );
    mainSession = await connect(url);
  }
  return evaluateIn(mainSession, expression, "메인 식 오류", { includeCommandLineAPI: true });
}

async function clickMenu(label) {
  const clicked = await mainEvaluate(`(() => {
    const { Menu } = require("electron")
    const find = (items) => {
      for (const item of items) {
        if (item.label === ${JSON.stringify(label)}) return item
        const inner = item.submenu ? find(item.submenu.items) : null
        if (inner) return inner
      }
      return null
    }
    const item = find(Menu.getApplicationMenu()?.items ?? [])
    if (!item || !item.enabled) return false
    item.click()
    return true
  })()`);
  if (!clicked) throw new Error(`앱 메뉴에 누를 수 있는 "${label}" 항목이 없음`);
}

/**
 * 메뉴 막대 아이콘의 메뉴에서 항목을 누른다. 숨긴 실행은 아이콘 없이 메뉴만 만들어 두고, 개발 실행의 확인용 손잡이(taskerDev)로 닿는다.
 * 할 일 항목은 "09:30 팀 모임"처럼 시각이 앞에 붙으므로 글자가 같거나 " <글자>"로 끝나는 항목을 고른다
 */
async function clickMenuBar(label) {
  const clicked = await mainEvaluate(`(() => {
    const label = ${JSON.stringify(label)}
    const item = globalThis.taskerDev?.menuBar.menu().items.find((i) => i.label === label || i.label.endsWith(" " + label))
    if (!item || !item.enabled) return false
    item.click()
    return true
  })()`);
  if (!clicked) throw new Error(`메뉴 막대 아이콘의 메뉴에 누를 수 있는 "${label}" 항목이 없음`);
}

async function openAiSession() {
  const launch = await mainEvaluate("taskerDev.aiConnection.read().launch");
  const connector = spawn(launch.command, launch.args, {
    env: { ...process.env, ...launch.env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  connector.stderr.setEncoding("utf8").on("data", (chunk) => appendFileSync(LOG, chunk.replace(/^/gm, "[ai] ")));
  const pending = new Map();
  let nextId = 1;
  let brokenLine = null;
  createInterface({ input: connector.stdout }).on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      brokenLine ??= `stdout에 JSON이 아닌 줄을 찍었다(AI 프로그램이 읽지 못한다): ${line.slice(0, 200)}`;
      for (const answer of pending.values()) answer({ error: { message: brokenLine } });
      pending.clear();
      return;
    }
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  });
  const write = (message) => connector.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  const request = async (method, params) => {
    if (brokenLine) throw new Error(`연결 프로그램 오류: ${brokenLine}`);
    const id = nextId++;
    const answered = new Promise((resolve) => pending.set(id, resolve));
    write({ id, method, params });
    const { result, error } = await answered;
    if (error) throw new Error(`연결 프로그램 오류: ${error.message}`);
    return result;
  };
  await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "verify-tasker", version: "1" },
  });
  write({ method: "notifications/initialized" });
  return { request, close: () => connector.stdin.end() };
}

async function callAi(call) {
  const [, name, input] = /^(\w+)\s*(.*)$/s.exec(call) ?? [];
  if (!name) throw new Error(`ai:<도구> <입력>으로 씁니다: ${call}`);
  aiSession ??= await openAiSession();
  const d = JSON.parse(readFileSync(join(OUT, "data/data.json"), "utf8"));
  const toolInput = runInNewContext(`JSON.stringify(${input || "{}"})`, { d, last: lastAiAnswer });
  const { content, isError = false } = await aiSession.request("tools/call", {
    name,
    arguments: JSON.parse(toolInput),
  });
  const { text } = content[0];
  lastAiAnswer = isError ? text : JSON.parse(text);
  return { isError, text };
}

function hasExited() {
  return app.exitCode !== null || app.signalCode !== null;
}

async function waitExit() {
  // 메인 프로세스 inspector가 붙어 있으면 Node는 끝나기 직전에 연결이 끊기기를 기다린다("Waiting for the debugger to disconnect"). 먼저 끊는다
  mainSession?.close();
  mainSession = null;
  await poll(
    () => hasExited(),
    () => new Error(`${STEP_TIMEOUT_MS / 1000}초 안에 앱이 끝나지 않음`),
  );
  if (app.exitCode !== 0) throw new Error(`앱이 종료 코드 0이 아니게 끝남: ${app.exitCode ?? app.signalCode}`);
  return "종료 코드 0";
}

async function waitUntil(expression) {
  await poll(
    () => evaluate(expression).catch(() => false),
    () => new Error(`${STEP_TIMEOUT_MS / 1000}초 안에 참이 되지 않음: ${expression}`),
  );
}

function withTimeout(promise, label, limitMs = STEP_TIMEOUT_MS * 2) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: ${limitMs / 1000}초 안에 끝나지 않음`)), limitMs);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function captureScreenshot() {
  await wait(REPAINT_MS);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  return data;
}

async function shoot(name) {
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, Buffer.from(await captureScreenshot(), "base64"));
  return file;
}

async function brightShare() {
  const data = await captureScreenshot();
  return evaluate(`(async () => {
    const bytes = Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
    const w = Math.round(bitmap.width / 4), h = Math.round(bitmap.height / 4)
    const ctx = new OffscreenCanvas(w, h).getContext("2d")
    ctx.drawImage(bitmap, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data
    let bright = 0
    for (let i = 0; i < px.length; i += 4) if (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] >= 200) bright++
    return Math.round((bright / (w * h)) * 1000) / 10
  })()`);
}

function shownTexts() {
  return evaluate(`[...document.querySelectorAll("body *")].flatMap((el) => {
    const isField = el.matches("input:not([type=checkbox], [type=radio]), textarea")
    const hasOwnText = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim())
    const { width, height } = el.getBoundingClientRect()
    if ((!isField && !hasOwnText) || width <= 1 || height <= 1) return []
    return [{ size: getComputedStyle(el).fontSize, text: (isField ? el.value || el.placeholder : el.textContent).trim().slice(0, 20) }]
  })`);
}

function point(text) {
  const m = /^(-?\d+),(-?\d+)$/.exec(text);
  if (!m) throw new Error(`좌표는 x,y로 씁니다: ${text}`);
  return { x: Number(m[1]), y: Number(m[2]) };
}

function offset(by) {
  return { x: mouse.x + by.x, y: mouse.y + by.y };
}

function centerOf(find, forClick) {
  let last;
  return poll(
    () =>
      centerNow(find, forClick).catch((error) => {
        last = error;
        return null;
      }),
    () => last,
  );
}

async function centerNow(find, forClick) {
  const target = await evaluate(`(() => {
    const el = ${find}
    if (!el) return null
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const r = el.getBoundingClientRect()
    const p = { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
    const hit = document.elementFromPoint(p.x, p.y)
    return { p, disabled: Boolean(el.disabled || el.closest('[aria-disabled="true"]')), coveredBy: hit && !el.contains(hit) && !hit.contains(el) ? hit.outerHTML.slice(0, 100) : null }
  })()`);
  if (!target) throw new Error("맞는 요소가 없음");
  if (forClick && target.disabled) throw new Error("요소가 꺼져 있음");
  if (forClick && target.coveredBy) throw new Error(`다른 요소가 덮고 있음: ${target.coveredBy}`);
  return target.p;
}

async function clickElement(find) {
  const p = await centerOf(find, true);
  await clickAt(p);
  return `${p.x},${p.y}`;
}

async function moveToElement(find) {
  const p = await centerOf(find, false);
  await moveTo(p);
  return `${p.x},${p.y}`;
}

async function clickAt(p) {
  await moveTo(p);
  await press();
  await release();
}

async function moveTo(to) {
  const from = mouse;
  for (let i = 1; i <= MOVE_PARTS; i++) {
    mouse = { x: from.x + ((to.x - from.x) * i) / MOVE_PARTS, y: from.y + ((to.y - from.y) * i) / MOVE_PARTS };
    await sendMouse("mouseMoved", buttons ? "left" : "none");
    await wait(16);
  }
}

async function press() {
  buttons = 1;
  await sendMouse("mousePressed", "left", { clickCount: 1 });
}

async function release() {
  buttons = 0;
  await sendMouse("mouseReleased", "left", { clickCount: 1 });
}

function sendMouse(type, button, extra = {}) {
  return page.send("Input.dispatchMouseEvent", { type, x: mouse.x, y: mouse.y, button, buttons, ...extra });
}

async function pressKeys(combo) {
  const names = combo.split("+");
  const last = names.pop();
  const mods = names.map(
    (n) =>
      MODIFIERS[n] ??
      (() => {
        throw new Error(`모르는 보조 키: ${n}`);
      })(),
  );
  const key = keyOf(last);
  let held = 0;
  for (const m of mods) {
    held |= m.bit;
    await sendKey("rawKeyDown", m, held);
  }
  // 글자를 넣는 키(보조 키 없는 Enter·Space·글자)는 keyDown으로 보내야 입력칸에 들어간다
  await sendKey(key.text && held === 0 ? "keyDown" : "rawKeyDown", key, held, EDIT_COMMANDS[combo]);
  await sendKey("keyUp", key, held);
  for (const m of mods.toReversed()) {
    held &= ~m.bit;
    await sendKey("keyUp", m, held);
  }
}

async function pressKeysWhileComposing(textAndCombo) {
  const [text, ...combo] = textAndCombo.split("+");
  const processKey = { ...keyOf(combo.at(-1)), windowsVirtualKeyCode: 229 };
  await page.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  await sendKey("rawKeyDown", processKey, 0);
  await page.send("Input.insertText", { text });
  await sendKey("keyUp", processKey, 0);
  await pressKeys(combo.join("+"));
}

function keyOf(name) {
  const letter = /^Key([A-Z])$/.exec(name)?.[1];
  if (letter)
    return {
      code: name,
      key: letter.toLowerCase(),
      windowsVirtualKeyCode: letter.charCodeAt(0),
      text: letter.toLowerCase(),
    };
  const digit = /^Digit(\d)$/.exec(name)?.[1];
  if (digit) return { code: name, key: digit, windowsVirtualKeyCode: digit.charCodeAt(0), text: digit };
  if (NAMED_KEYS[name]) return { code: name, ...NAMED_KEYS[name] };
  throw new Error(`모르는 키: ${name} (예: Enter, Escape, KeyZ, Digit1, ArrowDown)`);
}

function sendKey(type, { code, key, windowsVirtualKeyCode, text }, modifiers, commands) {
  return page.send("Input.dispatchKeyEvent", {
    type,
    code,
    key,
    windowsVirtualKeyCode,
    modifiers,
    ...(type === "keyDown" && text ? { text, unmodifiedText: text } : {}),
    ...(commands ? { commands } : {}),
  });
}

async function quit() {
  page?.close();
  mainSession?.close();
  aiSession?.close();
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, "exit");
    const force = setTimeout(() => app.kill("SIGKILL"), 5000);
    app.kill("SIGTERM");
    await exited;
    clearTimeout(force);
  }
}
