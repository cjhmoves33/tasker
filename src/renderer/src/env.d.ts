import type { TaskerApi } from "../../shared/ipc";

declare global {
  interface Window {
    tasker: TaskerApi;
  }
}
