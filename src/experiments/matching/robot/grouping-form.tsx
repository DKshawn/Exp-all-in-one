import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { companyGroupSizes, type Grouping } from "../grouping";
import { marketLimits } from "./market";
import styles from "../components/room.module.css";

export function CompanyGroupingForm({
  joined,
  target,
  surplusPercent,
  busy,
  start,
}: {
  joined: number;
  target: number;
  surplusPercent: number;
  busy: boolean;
  start: (setting: Grouping) => Promise<void>;
}) {
  const t = translator(useExperimentLanguage());
  const [by, setBy] = useState<Grouping["by"]>("size");
  const [size, setSize] = useState(String(target));
  const [count, setCount] = useState("1");
  const isSize = by === "size";
  const setting = { by, value: Number(isSize ? size : count) };
  const sizes = companyGroupSizes(joined, setting);
  const maxGroup = sizes[0] ?? 1;
  const distribution = new Map<number, number>();
  for (const n of sizes) distribution.set(n, (distribution.get(n) ?? 0) + 1);
  const validSurplus =
    surplusPercent <= marketLimits(maxGroup).maxSurplusPercent;
  const ready = sizes.length > 0 && validSurplus;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void start(setting);
      }}
    >
      <div className={styles.groupingInputs}>
        <label className="field">
          {t("グループ分け", "分组方式", "Grouping")}
          <select
            name="grouping"
            value={by}
            disabled={busy}
            onChange={(e) => setBy(e.target.value as Grouping["by"])}
          >
            <option value="size">
              {t("1グループの人数を指定", "按每组人数", "By group size")}
            </option>
            <option value="count">
              {t("グループ数を指定", "按组数", "By group count")}
            </option>
          </select>
        </label>
        <label className="field">
          {isSize
            ? t("1グループの参加者数", "每组参与者数", "Participants per group")
            : t("グループ数", "组数", "Groups")}
          <input
            type="number"
            name={isSize ? "groupSize" : "groups"}
            required
            step={1}
            min={isSize ? 2 : Math.max(1, Math.ceil(joined / 1000))}
            max={isSize ? 1000 : Math.max(joined, 1)}
            disabled={busy}
            value={isSize ? size : count}
            onChange={(e) => (isSize ? setSize : setCount)(e.target.value)}
          />
        </label>
      </div>
      {sizes.length > 0 && (
        <table
          className={styles.marketCounts}
          aria-label={t("グループ分けの予定", "预计分组", "Grouping preview")}
          aria-live="polite"
          aria-atomic="true"
        >
          <thead>
            <tr>
              <th scope="col">{t("グループ数", "组数", "Groups")}</th>
              <th scope="col">{t("各組の人数", "每组人数", "Group size")}</th>
            </tr>
          </thead>
          <tbody>
            {[...distribution].map(([n, groups]) => (
              <tr key={n}>
                <td>{groups}</td>
                <td>{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!validSurplus && (
        <p role="status">
          {t(
            "応募者の上限に収まるよう、グループを小さくしてください。",
            "请缩小每组人数，以符合应聘者人数上限。",
            "Use smaller groups to stay within the applicant limit.",
          )}
        </p>
      )}
      <button
        type="submit"
        className="button primary"
        disabled={busy || !ready}
      >
        {t("グループ分けして開始", "分组并开始", "Group and start")}
      </button>
    </form>
  );
}
