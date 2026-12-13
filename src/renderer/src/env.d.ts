import type { TaskerApi } from "../../shared/ipc";

declare global {
  interface Window {
    tasker: TaskerApi;
  }
}

declare module "react" {
  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}
