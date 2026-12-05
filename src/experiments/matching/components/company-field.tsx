"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";

export function CompanyField({
  value,
  change,
  max,
  disabled,
}: {
  value: string;
  max: number;
  disabled: boolean;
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
        max={max}
        disabled={disabled}
        step={1}
        required
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
