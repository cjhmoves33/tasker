import { toISODate } from "../shared/domain";

export const backupFileName = (now: Date): string => `Tasker 백업 ${toISODate(now)}.json`;
