"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";

export function CompanyField({
  value,
  change,
  max,
  min = 1,
  disabled,
}: {
  value: string;
  max: number;
  min?: number;
  disabled: boolean;
  change: (value: string) => void;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <label className="field">
      {t("企業数", "公司数", "Companies")}
      <input
        name="companyCount"
        type="number"
        min={min}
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
