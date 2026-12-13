import * as yearly from "@hyunbinseo/holidays-kr/all";
import type { HolidayList } from "../../../shared/domain";

/**
 * 앱에 넣은 한국 공휴일 목록(@hyunbinseo/holidays-kr, ADR 0004). 빌드할 때 함께 묶이고, 인터넷에서 받아오지 않는다.
 * 패키지는 해마다 y2026 같은 이름으로 그 해 목록을 내보낸다. 패키지를 올려 새 해가 생기면 여기는 고치지 않아도 된다.
 * 같은 날 공휴일이 겹치면 이름이 여럿이다(도메인이 함께 적는다).
 */
export const KOREAN_HOLIDAYS: HolidayList = {
  years: Object.keys(yearly).map((key) => Number(key.slice(1))),
  holidays: Object.values<Readonly<Record<string, readonly string[]>>>(yearly).flatMap((year) =>
    Object.entries(year).flatMap(([date, names]) => names.map((name) => ({ date, name }))),
  ),
};
