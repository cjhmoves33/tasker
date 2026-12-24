import { join } from "node:path";

type DataDirInput = { isPackaged: boolean; given: string | undefined; userData: string; appData: string };

export function dataDirFor({ isPackaged, given, userData, appData }: DataDirInput): string {
  return isPackaged ? userData : given || join(appData, "Tasker-dev");
}
