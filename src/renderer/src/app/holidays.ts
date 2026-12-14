import * as yearly from "@hyunbinseo/holidays-kr/all";
import type { HolidayList } from "../../../shared/domain";

const yearOfExportName = (name: string) => Number(name.replace(/^y/, ""));

export const KOREAN_HOLIDAYS: HolidayList = {
  coveredYears: Object.keys(yearly).map(yearOfExportName),
  holidays: Object.values<Readonly<Record<string, readonly string[]>>>(yearly).flatMap((year) =>
    Object.entries(year).flatMap(([date, names]) => names.map((name) => ({ date, name }))),
  ),
};
