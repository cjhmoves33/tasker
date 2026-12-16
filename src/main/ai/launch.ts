import { join, resolve } from "node:path";
import type { AiLaunch } from "../../shared/ipc";

export const OPENED_BY_AI = "--opened-by-ai";

type App = { execPath: string; mainDir: string; dataDir: string; isPackaged: boolean };

export function aiLaunch({ execPath, mainDir, dataDir, isPackaged }: App): AiLaunch {
  const bundle = resolve(execPath, "../../..");
  return {
    command: execPath,
    args: [join(mainDir, "aiConnector.js"), dataDir, ...(isPackaged ? [bundle] : [])],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };
}
