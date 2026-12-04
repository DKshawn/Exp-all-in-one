"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { designFor, type Profile } from "../design";

export function ProfileField({
  profile,
  onChange,
}: {
  profile: Profile;
  onChange: (v: Profile) => void;
}) {
  const t = translator(useExperimentLanguage()),
    design = designFor(profile);
  return (
    <label className="field">
      {t("グループ規模", "每组规模", "Group size")}
      <select
        name="profile"
        value={profile}
        onChange={(e) => onChange(e.target.value as Profile)}
      >
        <option value="formal">
          {t(
            "本実験 · 150人・7社",
            "正式实验 · 150 人、7 家公司",
            "Formal · 150 people, 7 firms",
          )}
        </option>
        <option value="practice">
          {t(
            "練習 · 3人・3社",
            "练习 · 3 人、3 家公司",
            "Practice · 3 people, 3 firms",
          )}
        </option>
      </select>
      <span className="field-help">
        {t("採用枠", "各公司名额", "Jobs per company")} ·{" "}
        {design.companies.map((c) => c.id + " " + c.capacity).join(" · ")}
      </span>
    </label>
  );
}
