"use client";

import { useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { minAlpha, validAlpha } from "../allocation";
import styles from "./setup.module.css";

export function PggAlphaField({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const t = translator(useExperimentLanguage());
  const id = useId();
  const valid = validAlpha(value);
  return (
    <div>
      <label className={`field ${styles.alpha}`}>
        {t(
          "限界個人還元率（α）",
          "边际人均回报率（α）",
          "Per capita return (α)",
        )}
        <input
          type="number"
          inputMode="decimal"
          name="alpha"
          min={minAlpha}
          step="0.01"
          required
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.valueAsNumber)}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : id}
        />
      </label>
      {!valid && (
        <p className="error-message" id={id} role="alert">
          {t(
            `${minAlpha} 以上の値を小数第2位までで入力してください。`,
            `请输入不小于 ${minAlpha} 的数，最多两位小数。`,
            `Enter a value of at least ${minAlpha} with up to two decimal places.`,
          )}
        </p>
      )}
    </div>
  );
}
