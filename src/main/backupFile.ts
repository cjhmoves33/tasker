import { toISODate } from "../shared/domain";

/** 내보내기 저장 창에 처음 적어 두는 파일 이름(spec-v3 "내보내기와 가져오기"). 날짜는 이 맥의 날짜다 */
export const backupFileName = (now: Date): string => `Tasker 백업 ${toISODate(now)}.json`;
