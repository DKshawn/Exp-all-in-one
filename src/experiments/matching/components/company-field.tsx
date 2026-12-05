"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { FORMAL_APPLICANTS } from "../design";

export function CompanyField({
  value,
  change,
}: {
  value: string;
  change: (value: string) => void;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <label className="field">
      {t("1グループの企業数", "每组公司数", "Companies per group")}
      <input
        name="companyCount"
        type="number"
        min={1}
        max={FORMAL_APPLICANTS}
        step={1}
        required
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
