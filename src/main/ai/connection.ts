import type { AiConnection, AiLaunch, AiQuestion, AiRequest, IpcResult } from "../../shared/ipc";
import { type AiServer, serveAi } from "./socket";
import { isAiOn, saveAiOn } from "./switch";
import { aiRequestFrom } from "./tools";

type Answer = IpcResult<unknown>;

type AppLine = {
  ask(request: AiRequest): Promise<Answer>;
  ready(): void;
  gone(): void;
  answered(id: number, answer: Answer): void;
};

const LIMITS = { readyMs: 15_000, answerMs: 10_000 };

export function createAppLine(send: (question: AiQuestion) => void, limits = LIMITS): AppLine {
  let isReady = false;
  let nextId = 1;
  const waiting = new Set<() => void>();
  const asked = new Map<number, (answer: Answer) => void>();

  const untilReady = () =>
    new Promise<boolean>((resolve) => {
      if (isReady) return resolve(true);
      const open = () => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        waiting.delete(open);
        resolve(false);
      }, limits.readyMs);
      waiting.add(open);
    });

  return {
    async ask(request) {
      if (!(await untilReady())) return { ok: false, reason: "Tasker 화면이 아직 열리지 않았습니다" };
      const id = nextId++;
      return new Promise((resolve) => {
        const finish = (answer: Answer) => {
          clearTimeout(timer);
          asked.delete(id);
          resolve(answer);
        };
        const timer = setTimeout(
          () => finish({ ok: false, reason: "Tasker가 답하지 않습니다. 바뀌었는지 다시 조회해 확인하세요" }),
          limits.answerMs,
        );
        asked.set(id, finish);
        send({ id, request });
      });
    },
    ready() {
      isReady = true;
      for (const open of waiting) open();
      waiting.clear();
    },
    gone() {
      isReady = false;
      for (const finish of asked.values())
        finish({ ok: false, reason: "Tasker 화면이 다시 열렸습니다. 바뀌었는지 다시 조회해 확인하세요" });
    },
    answered: (id, answer) => asked.get(id)?.(answer),
  };
}

type Options = { dir: string; launch: AiLaunch; line: AppLine };

type AiConnectionSwitch = {
  read(): AiConnection;
  set(on: boolean): Promise<AiConnection>;
  openIfOn(): Promise<void>;
};

export function createAiConnection({ dir, launch, line }: Options): AiConnectionSwitch {
  let server: AiServer | null = null;

  const answer = (message: unknown): Promise<Answer> => {
    const request = aiRequestFrom(message);
    return request.ok ? line.ask(request.value) : Promise.resolve(request);
  };
  const open = async () => {
    server ??= await serveAi(dir, answer);
  };
  const close = async () => {
    const closing = server;
    server = null;
    await closing?.close();
  };
  const read = (): AiConnection => ({ isOn: server !== null, launch });

  return {
    read,
    async set(on) {
      if (!on) {
        saveAiOn(dir, false);
        await close();
        return read();
      }
      await open();
      try {
        saveAiOn(dir, true);
      } catch (e) {
        await close();
        throw e;
      }
      return read();
    },
    async openIfOn() {
      if (isAiOn(dir)) await open();
    },
  };
}
