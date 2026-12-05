"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";

export function GroupingField({
  attendance,
  change,
}: {
  attendance: boolean;
  change: (value: boolean) => void;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <label className="field">
      {t("グループ分け", "分组方式", "Grouping")}
      <select
        name="grouping"
        value={attendance ? "attendance" : "fixed"}
        onChange={(e) => change(e.target.value === "attendance")}
      >
        <option value="attendance">
          {t("入室人数で分ける", "按到场人数分组", "Group by attendance")}
        </option>
        <option value="fixed">
          {t("グループ数を指定", "指定组数", "Set group count")}
        </option>
      </select>
    </label>
  );
}
