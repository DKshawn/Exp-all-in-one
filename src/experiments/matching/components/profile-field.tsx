"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import {
  designFor,
  validCompanyCount,
  FORMAL_APPLICANTS,
  type Profile,
} from "../design";

import styles from "./room.module.css";

export function ProfileField({
  profile,
  onChange,
  companyCount,
  onCompanyCountChange,
}: {
  profile: Profile;
  companyCount: string;
  onCompanyCountChange: (value: string) => void;
  onChange: (v: Profile) => void;
}) {
  const t = translator(useExperimentLanguage()),
    count = Number(companyCount),
    design =
      profile === "practice" || validCompanyCount(count)
        ? designFor(profile, count)
        : null;
  return (
    <>
      <label className="field">
        {t("グループ規模", "每组规模", "Group size")}
        <select
          name="profile"
          value={profile}
          onChange={(e) => onChange(e.target.value as Profile)}
        >
          <option value="formal">
            {t("本実験 · 150人", "正式实验 · 150 人", "Formal · 150 people")}
          </option>
          <option value="practice">
            {t(
              "練習 · 3人・3社",
              "练习 · 3 人、3 家公司",
              "Practice · 3 people, 3 firms",
            )}
          </option>
        </select>
      </label>
      {profile === "formal" && (
        <label className="field">
          {t("企業数", "公司数量", "Number of companies")}
          <input
            name="companyCount"
            type="number"
            min={1}
            max={FORMAL_APPLICANTS}
            step={1}
            required
            value={companyCount}
            onChange={(e) => onCompanyCountChange(e.target.value)}
          />
        </label>
      )}
      {design && (
        <p className={`field-help ${styles.quotas}`}>
          {t("採用枠", "各公司名额", "Jobs per company")} ·{" "}
          {design.companies.map((c) => c.id + " " + c.capacity).join(" · ")}
        </p>
      )}
    </>
  );
}
