#!/usr/bin/env node
// 빌드한 앱(out/)을 화면에 띄우지 않고(TASKER_HIDDEN=1) 켜서, Chrome DevTools Protocol로 실제 키보드·마우스 입력을 보내고 증거를 남긴다.
// 사용: node .claude/skills/verify-tasker/driver.mjs <증거 폴더> [--설정=값 ...] [단계 ...]   (SKILL.md "명령"·"단계" 표)
// 설정(--seed=… 또는 환경 변수 SEED=…): seed=<표본 json>(기본 scripts/capture/seed.json), state='<첫 화면 상태 JSON>',
//            theme=dark|light, login-item=<TASKER_LOGIN_ITEM 값>, file-dialog=<TASKER_FILE_DIALOG 값>,
//            today=<화면의 지금, 기본 2026-12-13T10:00>
// 데이터는 증거 폴더 안 data/에 표본을 복사해 쓴다. 실제 데이터 폴더(~/Library/Application Support/Tasker)는 건드리지 않는다.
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
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const STEP_TIMEOUT_MS = 10_000;
const MOVE_PARTS = 8;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const [outArg, ...restArgs] = process.argv.slice(2);
if (!outArg) {
  console.error("사용: node .claude/skills/verify-tasker/driver.mjs <증거 폴더> [--설정=값 ...] [단계 ...]");
  process.exit(2);
}
// 설정은 --이름=값 인자나 같은 뜻의 환경 변수로 받는다. 인자로 주면 명령이 늘 node …/driver.mjs로 시작해서
// 샌드박스 예외(.claude/settings.json의 sandbox.excludedCommands)와 맞는다. Electron은 샌드박스 안에서 뜨지 못한다
const OPTIONS = {
  seed: "SEED",
  state: "STATE",
  theme: "THEME",
  today: "TODAY",
  "login-item": "LOGIN_ITEM",
  "file-dialog": "FILE_DIALOG",
};
const given = {};
const stepArgs = [];
for (const arg of restArgs) {
  const m = /^--([a-z-]+)=(.*)$/s.exec(arg);
  if (!m) stepArgs.push(arg);
  else if (m[1] in OPTIONS) given[OPTIONS[m[1]]] = m[2];
  else {
    console.error(`모르는 설정: --${m[1]} (쓸 수 있는 설정: --${Object.keys(OPTIONS).join(", --")})`);
    process.exit(2);
  }
}
const option = (name) => given[name] ?? process.env[name];
// 표본 데이터의 날짜(밀린 할 일, D-n, 이번 달)가 이 날을 기준으로 쓰였다. 실제 날짜로 돌리면 날이 지날수록 시나리오가 깨진다
const TODAY = option("TODAY") ?? "2026-12-13T10:00";
const OUT = resolve(outArg);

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

// 화면 안에서 글자로 요소를 찾는다: 보이는 요소 가운데 글자가 정확히 같은 가장 안쪽 요소
const FIND_TEXT = `(text) => {
  const norm = (s) => s.replace(/\\s+/g, ' ').trim()
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const all = [...document.querySelectorAll('body *')].filter((el) => norm(el.textContent ?? '') === text && visible(el))
  return all.find((el) => ![...el.children].some((c) => all.includes(c))) ?? null
}`;

// 이름으로 입력칸·단추를 찾는다: 연결된 <label>의 글자, aria-label, 단추·메뉴 항목이면 그 글자가 정확히 같은 보이는 요소
const FIND_LABEL = `(text) => {
  const norm = (s) => (s ?? '').replace(/\\s+/g, ' ').trim()
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const named = (el) => norm(el.getAttribute('aria-label')) === text || [...(el.labels ?? [])].some((l) => norm(l.innerText) === text) || (el.matches('button, [role=button], [role=menuitem], [role=tab], [role=radio]') && norm(el.innerText) === text)
  return [...document.querySelectorAll('input, textarea, select, button, [role]')].find((el) => named(el) && visible(el)) ?? null
}`;

// macOS에서는 편집 단축키를 앱이 아니라 OS가 명령으로 바꿔 보낸다. DevTools로 보낼 때는 그 명령을 함께 적어야 한다
const EDIT_COMMANDS = { "Meta+KeyA": ["selectAll"] };

const STEPS = {
  shot: { example: "shot:처음", run: (name) => shoot(name) },
  wait: { example: "wait:500", run: (ms) => wait(Number(ms)) },
  "wait-for": { example: 'wait-for:document.querySelector("dialog")', run: (expr) => waitUntil(expr) },
  see: { example: "see:오늘", run: (text) => waitUntil(`document.body.innerText.includes(${JSON.stringify(text)})`) },
  "not-see": {
    example: "not-see:불러오지 못했습니다",
    run: (text) => check(`!document.body.innerText.includes(${JSON.stringify(text)})`),
  },
  check: { example: 'check:document.title === "Tasker"', run: (expr) => check(expr) },
  eval: { example: "eval:document.activeElement?.tagName", run: async (expr) => JSON.stringify(await evaluate(expr)) },
  click: {
    example: 'click:input[placeholder^="할 일 추가"]',
    run: (selector) => clickElement(`document.querySelector(${JSON.stringify(selector)})`),
  },
  "click-text": {
    example: "click-text:타임라인",
    run: (text) => clickElement(`(${FIND_TEXT})(${JSON.stringify(text)})`),
  },
  "click-label": {
    example: "click-label:시각",
    run: (text) => clickElement(`(${FIND_LABEL})(${JSON.stringify(text)})`),
  },
  "click-at": { example: "click-at:640,400", run: (xy) => clickAt(point(xy)) },
  hover: {
    example: "hover:.tk-bar",
    run: (selector) => moveToElement(`document.querySelector(${JSON.stringify(selector)})`),
  },
  "hover-text": { example: "hover-text:회의", run: (text) => moveToElement(`(${FIND_TEXT})(${JSON.stringify(text)})`) },
  "hover-js": {
    example: 'hover-js:[...document.querySelectorAll("[data-time=\\"10:00:00\\"]")].at(-1)',
    run: (expr) => moveToElement(`(${expr})`),
  },
  "move-by": { example: "move-by:32,0", run: (xy) => moveTo(offset(point(xy))) },
  "mouse-down": { example: "mouse-down:left", run: () => press() },
  "mouse-up": { example: "mouse-up:left", run: () => release() },
  drag: {
    example: "drag:96,0",
    run: async (xy) => {
      await press();
      await moveTo(offset(point(xy)));
      await release();
    },
  },
  wheel: {
    example: "wheel:0,300",
    run: (xy) => sendMouse("mouseWheel", "none", { deltaX: point(xy).x, deltaY: point(xy).y }),
  },
  type: {
    example: "type:내일 오후 3시 리뷰",
    run: async (text) => {
      await page.send("Input.insertText", { text });
    },
  },
  compose: {
    example: "compose:뷰",
    run: async (text) => {
      await page.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    },
  },
  key: { example: "key:Meta+KeyZ", run: (combo) => pressKeys(combo) },
  menu: { example: "menu:내보내기…", run: (label) => clickMenu(label) },
  "menu-bar": { example: "menu-bar:빠른 추가…", run: (label) => clickMenuBar(label) },
  "wait-exit": { example: "wait-exit", run: () => waitExit() },
  main: {
    example: 'main:require("node:fs").existsSync(process.env.TASKER_FILE_DIALOG)',
    run: async (expr) => {
      const value = await mainEvaluate(expr);
      if (!value) throw new Error(`메인 프로세스에서 참이 아님: ${expr}`);
      return JSON.stringify(value);
    },
  },
  data: { example: 'data:d.tasks.filter((t) => t.title === "리뷰").length === 1', run: (expr) => checkSaved(expr) },
  "bright-under": {
    example: "bright-under:5",
    run: async (percent) => {
      const bright = await brightShare();
      if (bright > Number(percent)) throw new Error(`밝은 픽셀이 화면의 ${bright}% (한도 ${percent}%)`);
      return `밝은 픽셀 ${bright}%`;
    },
  },
  viewport: {
    example: "viewport:960,600",
    run: async (wh) => {
      const { x: width, y: height } = point(wh);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 0, mobile: false });
      await wait(300); // 화면이 새 폭을 재고 다시 그릴 때까지
    },
  },
};

const steps = (stepArgs.length > 0 ? stepArgs : ["shot:처음"]).map((text) => {
  const at = text.indexOf(":");
  const name = at === -1 ? text : text.slice(0, at);
  const arg = at === -1 ? "" : text.slice(at + 1);
  if (!STEPS[name])
    fail(
      `모르는 단계: ${text}\n쓸 수 있는 단계: ${Object.values(STEPS)
        .map((s) => s.example)
        .join("  ")}`,
      2,
    );
  return { text, name, arg };
});

assertFreshBuild();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "data"), { recursive: true });
copyFileSync(
  option("SEED") ? resolve(option("SEED")) : join(ROOT, "scripts/capture/seed.json"),
  join(OUT, "data/data.json"),
);
const LOG = join(OUT, "run.log");
writeFileSync(LOG, "");

const appEnv = { ...process.env, TASKER_HIDDEN: "1", TASKER_DATA_DIR: join(OUT, "data") };
for (const [from, to] of [
  ["STATE", "TASKER_STATE"],
  ["THEME", "TASKER_THEME"],
  ["LOGIN_ITEM", "TASKER_LOGIN_ITEM"],
  ["FILE_DIALOG", "TASKER_FILE_DIALOG"],
]) {
  if (option(from) !== undefined) appEnv[to] = option(from);
}
delete appEnv.ELECTRON_RENDERER_URL;
delete appEnv.ELECTRON_RUN_AS_NODE;

// 앱 메뉴를 누르거나 메인 프로세스를 볼 단계가 있을 때만 메인 프로세스의 inspector를 연다
const needsMain = steps.some((step) => ["menu", "menu-bar", "main"].includes(step.name));
const app = spawn(ELECTRON, [".", "--remote-debugging-port=0", ...(needsMain ? ["--inspect=0"] : [])], {
  cwd: ROOT,
  env: appEnv,
  stdio: ["ignore", "pipe", "pipe"],
});
const pageErrors = [];
let devtoolsPort = null;
let mainInspectorUrl = null;
let mainSession = null;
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
  page = await connect(await pageSocketUrl());
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  // 숨긴 창은 포커스를 받지 못한다. 포커스가 있는 창처럼 보이게 해 :focus-visible, focus 이벤트가 실제처럼 돈다
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await freezeToday();
  await waitUntil('document.readyState === "complete" && document.body.innerText.trim().length > 0');
  say(
    `준비됨: ${await evaluate("`${innerWidth}x${innerHeight}, 화면의 지금 ${new Date().toLocaleString('sv')}`")}, 데이터 ${join(OUT, "data")}`,
  );
  for (const [i, step] of steps.entries()) {
    const result = await withTimeout(STEPS[step.name].run(step.arg), step.text);
    say(`${String(i + 1).padStart(2)}. ok   ${step.text}${result ? `  → ${result}` : ""}`);
  }
  await wait(400); // 단계 뒤에 늦게 나는 오류와 300ms 묶음 저장을 기다린다
  if (pageErrors.length > 0) throw new Error(`화면 오류 ${pageErrors.length}개:\n${pageErrors.join("\n")}`);
  say(`통과. 증거: ${OUT}`);
  await quit();
} catch (error) {
  say(`실패: ${error instanceof Error ? error.message : String(error)}`);
  // 끝났거나 끝나는 중인 앱은 찍기에 답하지 않을 수 있다. 끝났으면 찍지 않고, 길어도 3초만 기다린다
  if (page && !hasExited()) await Promise.race([shoot("실패").catch(() => {}), wait(3000)]);
  await quit();
  process.exit(1);
}

function say(line) {
  console.log(line);
  appendFileSync(LOG, `${line}\n`);
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

/** src가 out보다 새로우면 옛 빌드를 확인하게 되므로 멈춘다 */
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

async function pageSocketUrl() {
  for (let i = 0; i < 150; i++) {
    if (app.exitCode !== null) throw new Error("앱이 DevTools를 열기 전에 끝났습니다(run.log의 [app] 줄 확인)");
    if (devtoolsPort) {
      const targets = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`)
        .then((r) => r.json())
        .catch(() => []);
      const target = targets.find(
        (t) => t.type === "page" && t.url.startsWith("file:") && t.url.includes("/out/renderer/index.html"),
      );
      if (target) return target.webSocketDebuggerUrl;
    }
    await wait(100);
  }
  throw new Error("15초 안에 앱 화면을 찾지 못했습니다");
}

function connect(url) {
  const ws = new WebSocket(url);
  const pending = new Map();
  let nextId = 1;
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      const d = message.params.exceptionDetails;
      pageErrors.push(d.exception?.description ?? d.text);
      appendFileSync(LOG, `[page-error] ${d.exception?.description ?? d.text}\n`);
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

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(`식 오류: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
  return result.value;
}

async function check(expression) {
  if (!(await evaluate(expression))) throw new Error(`참이 아님: ${expression}`);
}

/** 저장된 data.json(d)으로 식을 본다. 화면은 300ms 묶어 저장하므로 참이 될 때까지 기다린다 */
async function checkSaved(expression) {
  const file = join(OUT, "data/data.json");
  const start = Date.now();
  let last;
  while (Date.now() - start < STEP_TIMEOUT_MS) {
    try {
      // 식은 다른 단계처럼 화면 안에서 계산한다. 파일 내용을 d로 넘긴다. 앱이 끝난 뒤(wait-exit)에는 드라이버에서 계산한다
      const json = readFileSync(file, "utf8");
      const ok = hasExited()
        ? runInNewContext(`(${expression})`, { d: JSON.parse(json) })
        : await evaluate(`((d) => (${expression}))(${json})`);
      if (ok) return;
    } catch (error) {
      last = error;
    }
    await wait(100);
  }
  throw new Error(`저장된 데이터에서 참이 되지 않음: ${expression}${last ? ` (${last.message})` : ""}`);
}

/**
 * 화면의 시계를 TODAY에 맞춘다. 페이지가 처음 뜰 때는 실제 시계로 떴으므로, 시계를 바꾸는 스크립트를 걸고 다시 불러온다.
 * 시계는 TODAY에서 흘러가므로 타이머와 묶음 저장은 그대로 돈다. 메인 프로세스(메뉴 막대 등)는 실제 시계다
 */
async function freezeToday() {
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
  await page.send("Page.reload");
  await wait(300);
}

/** 메인 프로세스(Node)에서 식을 계산한다. require를 쓸 수 있다 */
async function mainEvaluate(expression) {
  if (!mainSession) {
    const start = Date.now();
    while (!mainInspectorUrl) {
      if (Date.now() - start > STEP_TIMEOUT_MS) throw new Error("메인 프로세스의 inspector 주소를 찾지 못했습니다");
      await wait(100);
    }
    mainSession = await connect(mainInspectorUrl);
  }
  const { result, exceptionDetails } = await mainSession.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    includeCommandLineAPI: true,
  });
  if (exceptionDetails)
    throw new Error(`메인 식 오류: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
  return result.value;
}

/** 앱 메뉴에서 이름이 같은 항목을 찾아 누른다. 드라이버의 입력은 화면에만 닿아서 메뉴는 메인 프로세스에서 누른다 */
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
 * 할 일 항목은 "09:30 스탠드업"처럼 시각이 앞에 붙으므로 글자가 같거나 " <글자>"로 끝나는 항목을 고른다
 */
async function clickMenuBar(label) {
  const clicked = await mainEvaluate(`(() => {
    const label = ${JSON.stringify(label)}
    const item = globalThis.taskerDev?.menuBar.menu().items.find((i) => i.label === label || i.label.endsWith(" " + label))
    if (!item || !item.enabled) return false
    item.click()
    return true
  })()`);
  if (!clicked) throw new Error(`메뉴 막대 메뉴에 누를 수 있는 "${label}" 항목이 없음`);
}

function hasExited() {
  return app.exitCode !== null || app.signalCode !== null;
}

/** 앱이 스스로 끝날 때까지 기다린다(메뉴 막대의 "종료", app.quit()). 끝난 뒤에는 저장 파일을 보는 data: 단계만 쓸 수 있다 */
async function waitExit() {
  // 메인 프로세스 inspector가 붙어 있으면 Node는 끝나기 직전에 연결이 끊기기를 기다린다("Waiting for the debugger to disconnect"). 먼저 끊는다
  mainSession?.close();
  mainSession = null;
  const start = Date.now();
  while (!hasExited()) {
    if (Date.now() - start > STEP_TIMEOUT_MS) throw new Error(`${STEP_TIMEOUT_MS / 1000}초 안에 앱이 끝나지 않음`);
    await wait(100);
  }
  return `종료 코드 ${app.exitCode ?? app.signalCode}`;
}

async function waitUntil(expression) {
  const start = Date.now();
  while (Date.now() - start < STEP_TIMEOUT_MS) {
    if (await evaluate(expression).catch(() => false)) return;
    await wait(100);
  }
  throw new Error(`${STEP_TIMEOUT_MS / 1000}초 안에 참이 되지 않음: ${expression}`);
}

function withTimeout(promise, label) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label}: ${(STEP_TIMEOUT_MS * 2) / 1000}초 안에 끝나지 않음`)),
      STEP_TIMEOUT_MS * 2,
    );
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function shoot(name) {
  await wait(150); // 마지막 입력의 다시 그리기를 기다린다
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, Buffer.from(data, "base64"));
  return file;
}

/** 지금 화면을 찍어 밝은 픽셀(밝기 200 이상)이 몇 %인지 센다. 다크 모드에 밝은 덩어리가 생겼는지 볼 때 쓴다 */
async function brightShare() {
  await wait(150);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  return evaluate(`(async () => {
    // 앱의 CSP가 data: 주소의 fetch를 막으므로 직접 바이트로 바꾼다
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

function point(text) {
  const m = /^(-?\d+),(-?\d+)$/.exec(text);
  if (!m) throw new Error(`좌표는 x,y로 씁니다: ${text}`);
  return { x: Number(m[1]), y: Number(m[2]) };
}

function offset(by) {
  return { x: mouse.x + by.x, y: mouse.y + by.y };
}

/**
 * 요소의 가운데를 찾는다. 요소가 없으면 생길 때까지 기다린다. 누를 때(forClick)는 꺼져 있거나 다른 요소가 덮고 있어도
 * 사람이 누를 수 없으므로 그렇지 않게 될 때까지 기다리고, 끝내 그대로면 실패한다(불러오는 중에 잠깐 꺼진 단추, 열리는 중인 대화상자).
 * 마우스를 올리기만 할 때는 덮여 있어도 된다(끄는 동안 끌리는 요소가 그 자리를 덮는다)
 */
async function centerOf(find, forClick) {
  const start = Date.now();
  for (;;) {
    try {
      return await centerNow(find, forClick);
    } catch (error) {
      if (Date.now() - start > STEP_TIMEOUT_MS) throw error;
      await wait(100);
    }
  }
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
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, "exit");
    const force = setTimeout(() => app.kill("SIGKILL"), 5000);
    app.kill("SIGTERM");
    await exited;
    clearTimeout(force);
  }
}
