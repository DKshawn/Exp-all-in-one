"use client";
import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { designFor, FORMAL_APPLICANTS, profileForSize } from "../design";
import { planGrouping, validGrouping, type Grouping } from "../grouping";
import styles from "./room.module.css";

export function GroupingField({
  saved,
  joined,
  companies,
  busy,
  command,
}: {
  saved: Grouping;
  joined: number;
  companies: number;
  busy: boolean;
  command: (action: "configure" | "start", grouping: Grouping) => Promise<void>;
}) {
  const t = translator(useExperimentLanguage());
  const [by, setBy] = useState(saved.by);
  const [size, setSize] = useState(
    String(
      saved.by === "size"
        ? saved.value
        : Math.max(
            companies,
            Math.min(FORMAL_APPLICANTS, Math.ceil(joined / saved.value)),
          ),
    ),
  );
  const [count, setCount] = useState(
    String(
      saved.by === "count"
        ? saved.value
        : Math.max(1, Math.ceil(joined / saved.value)),
    ),
  );
  const isSize = by === "size";
  const setting = { by, value: Number(isSize ? size : count) };
  const valid = validGrouping(setting, companies);
  const plan = valid ? planGrouping(joined, companies, setting) : null;
  const dirty = saved.by !== by || saved.value !== setting.value;
  const showQuotas =
    plan && plan.size <= FORMAL_APPLICANTS && (isSize || joined > 0);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (plan?.ready && !busy) void command("start", setting);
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
              {t("1組の人数を指定", "按每组人数", "By group size")}
            </option>
            <option value="count">
              {t("グループ数を指定", "按组数", "By group count")}
            </option>
          </select>
        </label>
        <label className="field">
          {isSize
            ? t("1グループの応募者数", "每组应聘者数", "Applicants per group")
            : t("グループ数", "组数", "Groups")}
          <input
            name={isSize ? "groupSize" : "groups"}
            type="number"
            required
            step={1}
            min={isSize ? companies : 1}
            max={
              isSize
                ? FORMAL_APPLICANTS
                : Math.floor(MAX_ROOM_PARTICIPANTS / companies)
            }
            disabled={busy}
            value={isSize ? size : count}
            onChange={(e) => (isSize ? setSize : setCount)(e.target.value)}
          />
        </label>
      </div>
      <p>
        {t("入室済み", "已入室", "Joined")} {joined} ·{" "}
        {t(
          `${companies}社`,
          `${companies} 家公司`,
          `${companies} ${companies === 1 ? "company" : "companies"}`,
        )}
      </p>
      {plan && (isSize || joined > 0) && (
        <p aria-live="polite">
          {t(
            `予定 ${plan.groups}組 · 1組${plan.size}人 · ロボット ${plan.robots}体`,
            `预计 ${plan.groups} 组 · 每组 ${plan.size} 人 · 需补 ${plan.robots} 名机器人`,
            `Groups planned: ${plan.groups} · ${plan.size} per group · Robots needed: ${plan.robots}`,
          )}
        </p>
      )}
      {showQuotas && (
        <p className={styles.quotas}>
          {t("採用枠", "各公司名额", "Jobs per company")} ·{" "}
          {designFor(profileForSize(plan.size, companies), companies, plan.size)
            .companies.map((c) => c.id + " " + c.capacity)
            .join(" · ")}
        </p>
      )}
      {!valid && (
        <p role="status">
          {isSize
            ? t(
                `1組の人数は${companies}〜${FORMAL_APPLICANTS}人です。`,
                `每组人数可设为 ${companies} 至 ${FORMAL_APPLICANTS} 人。`,
                `Enter ${companies}–${FORMAL_APPLICANTS} applicants per group.`,
              )
            : t(
                "有効なグループ数を入力してください。",
                "请输入有效的组数。",
                "Enter a valid group count.",
              )}
        </p>
      )}
      {plan && !isSize && joined > 0 && !plan.ready && (
        <p role="status">
          {t(
            "各組に学生1人以上、応募者150人以下となるように設定してください。",
            "每组至少需要 1 名学生，最多容纳 150 名应聘者。",
            "Each group needs at least one student and can have up to 150 applicants.",
          )}
        </p>
      )}
      <div className="matching-actions">
        {dirty && (
          <button
            className="button secondary"
            type="button"
            disabled={busy || !valid}
            onClick={() => void command("configure", setting)}
          >
            {t("設定を保存", "保存设置", "Save settings")}
          </button>
        )}
        <button className="button primary" disabled={busy || !plan?.ready}>
          {t("グループ分けして開始", "分组并开始", "Group and start")}
        </button>
      </div>
    </form>
  );
}
