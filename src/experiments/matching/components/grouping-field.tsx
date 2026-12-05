"use client";
import { useId, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import {
  designFor,
  FORMAL_APPLICANTS,
  profileForSize,
  validGroupSize,
} from "../design";
import {
  planGrouping,
  validGrouping,
  type GroupingUpdate,
  type Grouping,
} from "../grouping";
import { CompanyField } from "./company-field";
import { INFORMATION_LEVELS, type InformationLevel } from "../information";
import { informationName, informationScope } from "./labels";
import styles from "./room.module.css";

export function GroupingField({
  saved,
  joined,
  fixedCapacity,
  companies: savedCompanies,
  informationLevel: savedInformation,
  busy,
  command,
}: {
  saved: Grouping;
  joined: number;
  fixedCapacity?: number;
  companies: number;
  informationLevel: InformationLevel;
  busy: boolean;
  command: (
    action: "configure" | "start",
    grouping: GroupingUpdate,
  ) => Promise<void>;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [informationLevel, setInformationLevel] = useState(savedInformation);
  const disclosureId = useId();
  const [companyInput, setCompanyInput] = useState(String(savedCompanies));
  const companies = Number(companyInput);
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
  const setting = {
    by,
    value: Number(isSize ? size : count),
    companyCount: companies,
    informationLevel,
  };
  const maxCompanies =
    isSize && validGroupSize(Number(size)) ? Number(size) : FORMAL_APPLICANTS;
  const validCompanies = validGroupSize(companies) && companies <= maxCompanies;
  const valid = validGrouping(setting, companies);
  const plan = valid ? planGrouping(joined, companies, setting) : null;
  const ready =
    plan?.ready && (fixedCapacity === undefined || joined === fixedCapacity);
  const dirty =
    companies !== savedCompanies ||
    informationLevel !== savedInformation ||
    saved.by !== by ||
    saved.value !== setting.value;
  const showQuotas =
    plan && plan.size <= FORMAL_APPLICANTS && (isSize || joined > 0);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void command("start", setting);
      }}
    >
      <div className={styles.groupingInputs}>
        {fixedCapacity === undefined && (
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
        )}
        <label className="field">
          {isSize
            ? t("1グループの応募者数", "每组应聘者数", "Applicants per group")
            : t("グループ数", "组数", "Groups")}
          <input
            name={isSize ? "groupSize" : "groups"}
            readOnly={fixedCapacity !== undefined}
            type="number"
            required
            step={1}
            min={isSize && validGroupSize(companies) ? companies : 1}
            max={
              isSize
                ? FORMAL_APPLICANTS
                : Math.floor(
                    MAX_ROOM_PARTICIPANTS /
                      (validGroupSize(companies) ? companies : 1),
                  )
            }
            disabled={busy}
            value={isSize ? size : count}
            onChange={(e) => (isSize ? setSize : setCount)(e.target.value)}
          />
        </label>
        <CompanyField
          value={companyInput}
          change={setCompanyInput}
          max={maxCompanies}
          disabled={busy}
        />
      </div>
      <fieldset
        className={styles.rangeField}
        disabled={busy}
        aria-describedby={disclosureId + "-base"}
      >
        <legend id={disclosureId}>
          {t("情報公開の範囲", "信息公开程度", "Information disclosure")}
        </legend>
        <p id={disclosureId + "-base"}>
          {t(
            "提出前に、どの条件でも自分の得点と各社の採用枠を確認できます。",
            "提交志愿前，所有档位都显示本人在各公司的得分和各公司的招聘名额。",
            "Before submitting, all applicants see their own points and the number of jobs at each company.",
          )}
        </p>
        <table
          className={styles.disclosureTable}
          aria-labelledby={disclosureId}
        >
          <thead>
            <tr>
              <th scope="col">{t("条件", "档位", "Level")}</th>
              <th scope="col">
                {t("追加の公開情報", "额外公开的信息", "Also visible")}
              </th>
            </tr>
          </thead>
          <tbody>
            {INFORMATION_LEVELS.map((level) => {
              const id = disclosureId + "-" + level;
              return (
                <tr key={level}>
                  <th scope="row">
                    <label htmlFor={id}>
                      <input
                        id={id}
                        type="radio"
                        name="informationLevel"
                        value={level}
                        checked={level === informationLevel}
                        onChange={() => setInformationLevel(level)}
                        aria-labelledby={id + "-name"}
                        aria-describedby={id + "-scope"}
                      />
                      <span id={id + "-name"}>
                        {informationName(level, lang)}
                      </span>
                    </label>
                  </th>
                  <td>
                    <label id={id + "-scope"} htmlFor={id}>
                      {informationScope(level, lang)}
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </fieldset>
      <p>
        {t("入室済み", "已入室", "Joined")} {joined}
        {fixedCapacity !== undefined && ` / ${fixedCapacity}`}
      </p>
      {fixedCapacity === undefined && plan && (isSize || joined > 0) && (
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
          {!validCompanies
            ? t(
                `企業数は1〜${maxCompanies}社です。`,
                `每组公司数可设为 1 至 ${maxCompanies} 家。`,
                `Enter 1–${maxCompanies} companies per group.`,
              )
            : isSize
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
        <button className="button primary" disabled={busy || !ready}>
          {fixedCapacity === undefined
            ? t("グループ分けして開始", "分组并开始", "Group and start")
            : t("実験を開始", "开始实验", "Start experiment")}
        </button>
      </div>
    </form>
  );
}
