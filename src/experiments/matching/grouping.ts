import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { validCompanyCount, validMarketSize } from "./design";
import type { InformationLevel } from "./information";

export type Grouping = { by: "size" | "count"; value: number };

export type GroupingUpdate = Grouping & {
  condition?: import("./study").Condition;
  order?: number;
  companyCount?: number;
  informationLevel?: InformationLevel;
};

export function validGrouping(setting: Grouping, companies: number) {
  return setting.by === "size"
    ? validMarketSize(setting.value, companies)
    : validCompanyCount(companies) &&
        Number.isInteger(setting.value) &&
        setting.value >= 1 &&
        setting.value <= Math.floor(MAX_ROOM_PARTICIPANTS / companies);
}

export function planGrouping(
  joined: number,
  companies: number,
  setting: Grouping,
) {
  const groups =
    setting.by === "count" ? setting.value : Math.ceil(joined / setting.value);
  const size =
    setting.by === "size"
      ? setting.value
      : Math.max(companies, Math.ceil(joined / groups));
  const ready =
    validGrouping(setting, companies) &&
    joined > 0 &&
    joined <= MAX_ROOM_PARTICIPANTS &&
    groups <= joined;
  return { groups, size, robots: size * groups - joined, ready };
}

// Count-based groups distribute students as evenly as possible. A size target
// fills each group in turn, leaving any vacancies in the last one.
export function studentsInGroup(
  joined: number,
  setting: Grouping,
  groups: number,
  index: number,
) {
  if (setting.by === "size")
    return Math.min(setting.value, joined - index * setting.value);
  return Math.floor(joined / groups) + (index < joined % groups ? 1 : 0);
}
