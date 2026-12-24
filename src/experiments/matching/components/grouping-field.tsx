"use client";
import { useId, useState } from "react";
import { useGroupingSave, type SaveGrouping } from "./use-grouping-save";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import {
  designFor,
  MAX_COMPANY_COUNT,
  validCompanyCount,
  validGroupSize,
} from "../design";
import {
  planGrouping,
  validGrouping,
  type GroupingUpdate,
  type Grouping,
} from "../grouping";
import { CompanyField } from "./company-field";
import { CompanyHiringLimits } from "./company-hiring-limits";
import { INFORMATION_LEVELS, type InformationLevel } from "../information";
import { informationName, informationScope } from "./labels";
import { AlgorithmOrder } from "./algorithm-order";
import { CONDITIONS, type Study } from "../study";
import { conditionName, timeoutRule } from "./study-labels";
import { DEFAULT_ROUND_SECONDS, MAX_ROUND_SECONDS } from "../round-clock";
import styles from "./room.module.css";

export function GroupingField({
  saved,
  study,
  joined,
  fixedCapacity,
  companies: savedCompanies,
  informationLevel: savedInformation,
  busy: submitting,
  revision: roomRevision,
  onSave,
  onStart,
}: {
  saved: Grouping;
  study?: Study;
  joined: number;
  fixedCapacity?: number;
  companies: number;
  informationLevel: InformationLevel;
  busy: boolean;
  revision?: number;
  onSave: SaveGrouping;
  onStart: (grouping: GroupingUpdate) => Promise<void>;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const disclosureId = useId();
  const revision = roomRevision ?? 0;
  const saving = useGroupingSave(revision, onSave);
  const initial = () => ({
    revision,
    informationLevel: savedInformation,
    condition: study?.condition ?? "own",
    order: study?.order ?? 0,
    untimed: !study?.roundSeconds,
    seconds: String(study?.roundSeconds || DEFAULT_ROUND_SECONDS),
    companyInput: String(savedCompanies),
    by: saved.by,
    size: String(
      saved.by === "size"
        ? saved.value
        : Math.max(savedCompanies, Math.ceil(joined / saved.value)),
    ),
    count: String(
      saved.by === "count"
        ? saved.value
        : Math.max(1, Math.ceil(joined / saved.value)),
    ),
  });
  const [draft, setDraft] = useState(initial);
  // A poll reflecting our own save must not remount the form or steal focus.
  const newer = revision > saving.revision;
  const fields = newer && revision > draft.revision ? initial() : draft;
  const {
    informationLevel,
    condition,
    order,
    untimed,
    seconds,
    companyInput,
    by,
    size,
    count,
  } = fields;
  const companies = Number(companyInput);
  const isSize = by === "size";
  const minCompanies = study ? 2 : 1;

  function settingsFor(input: typeof fields) {
    const n = Number(input.companyInput);
    const setting = {
      by: input.by,
      value: Number(input.by === "size" ? input.size : input.count),
      companyCount: n,
      ...(study
        ? {
            condition: input.condition,
            order: input.order,
            roundSeconds: input.untimed ? 0 : Number(input.seconds),
          }
        : { informationLevel: input.informationLevel }),
    };
    const valid = n >= minCompanies && validGrouping(setting, n);
    const seconds = Number(input.seconds);
    const validTime =
      !study ||
      input.untimed ||
      (Number.isInteger(seconds) &&
        seconds >= 1 &&
        seconds <= MAX_ROUND_SECONDS);
    return { valid, validTime, setting: valid && validTime ? setting : null };
  }
  function change(patch: Partial<typeof fields>) {
    const next = { ...fields, ...patch, revision };
    setDraft(next);
    const { setting: update } = settingsFor(next);
    if (update) saving.schedule(update);
    else saving.cancel();
  }
  const { valid, validTime, setting } = settingsFor(fields);
  const maxCompanies =
    isSize && validGroupSize(Number(size))
      ? Math.min(Number(size), MAX_COMPANY_COUNT)
      : MAX_COMPANY_COUNT;
  const validCompanies =
    validCompanyCount(companies) && companies <= maxCompanies;
  const plan = valid
    ? planGrouping(joined, companies, {
        by,
        value: Number(isSize ? size : count),
      })
    : null;
  const ready =
    setting &&
    plan?.ready &&
    (fixedCapacity === undefined || joined === fixedCapacity);
  const status = newer ? "idle" : saving.status;
  const conflict = status === "conflict";
  const busy = submitting || conflict;
  const showQuotas = plan && (isSize || plan.ready);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (setting && !busy) {
          setDraft(fields);
          saving.schedule(setting, true);
        }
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
              onChange={(e) => change({ by: e.target.value as Grouping["by"] })}
            >
              <option value="size">
                {t("1グループの人数を指定", "按每组人数", "By group size")}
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
            min={isSize && validCompanyCount(companies) ? companies : 1}
            max={
              isSize
                ? MAX_ROOM_PARTICIPANTS
                : Math.floor(
                    MAX_ROOM_PARTICIPANTS /
                      (validCompanyCount(companies) ? companies : 1),
                  )
            }
            disabled={busy}
            value={isSize ? size : count}
            onChange={(e) =>
              change(
                isSize ? { size: e.target.value } : { count: e.target.value },
              )
            }
          />
        </label>
        <CompanyField
          value={companyInput}
          change={(companyInput) => change({ companyInput })}
          max={maxCompanies}
          min={minCompanies}
          disabled={busy}
        />
      </div>
      <p>
        {t("入室済み", "已入室", "Joined")} {joined}
        {fixedCapacity !== undefined && ` / ${fixedCapacity}`}
      </p>
      {fixedCapacity === undefined && plan?.ready && (
        <table
          className={styles.marketCounts}
          aria-label={t("グループ分けの予定", "预计分组", "Grouping preview")}
          aria-live="polite"
          aria-atomic="true"
        >
          <thead>
            <tr>
              <th scope="col">{t("グループ数", "组数", "Groups")}</th>
              <th scope="col">
                {t(
                  "1グループの応募者数",
                  "每组应聘者数",
                  "Applicants per group",
                )}
              </th>
              <th scope="col">
                {t("ロボット総数", "机器人总数", "Total robots")}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{plan.groups}</td>
              <td>{plan.size}</td>
              <td>{plan.robots}</td>
            </tr>
          </tbody>
        </table>
      )}
      {showQuotas && (
        <CompanyHiringLimits
          study={study}
          companies={designFor("formal", companies, plan.size).companies}
        />
      )}
      {study && (
        <>
          <p>
            {study.preferenceVersion === 2
              ? t(
                  "優良企業はA（技術系）とB（企画系）です。グループ内の応募者番号が奇数ならAが40・Bが20、偶数ならAが20・Bが40、他社は10です。各社との相性（独立に0〜40を抽選）を加えて順位を決め、3ラウンド共通の得点表を作ります。",
                  "A（技术类）和 B（企划类）为优秀企业。组内应聘者编号为奇数时，A 为 40、B 为 20；偶数时相反。其他企业为 10。每人对每家企业独立抽取 0–40 的契合度，加总后按名次给分，三轮共用同一张表。",
                  "A (technical) and B (planning) are top-tier. For odd applicant numbers within a group, A has quality 40 and B 20. For even numbers the values are reversed. All other companies have quality 10. An independent fit draw (0–40) per applicant and company is added before ranking. Rank payoffs are fixed for all three rounds.",
                )
              : t(
                  "企業番号順で最初の4分の1（端数切り上げ）が優良企業です。企業の質（優良30、一般10）と応募者ごと・企業ごとに抽選する相性（0〜40）の合計順に、各社に異なる整数の得点を割り当てます。得点表は3ラウンド共通です。",
                  "按企业编号，前四分之一（向上取整）为优秀企业。企业质量（优秀 30、一般 10）与个人契合度（每人对各企业独立抽取 0–40）之和决定排序，每个名次对应不同的整数得分。三轮共用同一张得分表。",
                  "The first quarter of companies by ID, rounded up, are top-tier. For each applicant, company quality (30 for top-tier, 10 for standard) plus a separate random fit value (0–40) for each company determines the true ranking. Each rank pays a different whole number of points in all three rounds.",
                )}
          </p>
          <AlgorithmOrder
            order={order}
            disabled={busy}
            onChange={(order) => change({ order })}
          />
          <div className={styles.clockSetting}>
            <label className="field">
              {t("各回の制限時間（秒）", "每轮限时（秒）", "Seconds per round")}
              <input
                type="number"
                name="roundSeconds"
                min={1}
                max={MAX_ROUND_SECONDS}
                required
                disabled={busy || untimed}
                value={untimed ? "" : seconds}
                onChange={(event) => change({ seconds: event.target.value })}
              />
            </label>
            <label className={styles.single}>
              <input
                type="checkbox"
                checked={untimed}
                disabled={busy}
                onChange={(event) => change({ untimed: event.target.checked })}
              />
              {t("無制限", "不限时", "Unlimited")}
            </label>
          </div>
          <p>{timeoutRule(t)}</p>
        </>
      )}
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
            "どの条件でも、応募者は提出前に自分の得点と各社が採用できる人数を確認できます。",
            "提交志愿前，所有档位都显示本人在各公司的得分，以及各公司最多可录用的人数。",
            "At every level, applicants see their own points and how many people each company can hire before they submit.",
          )}
        </p>
        {study ? (
          <table
            aria-labelledby={disclosureId}
            className={styles.disclosureTable}
          >
            <tbody>
              {CONDITIONS.map((c) => (
                <tr key={c}>
                  <th scope="row">
                    <label>
                      <input
                        type="radio"
                        name="condition"
                        value={c}
                        checked={condition === c}
                        onChange={() => change({ condition: c })}
                      />
                      {conditionName(c, t)}
                    </label>
                  </th>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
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
                          onChange={() => change({ informationLevel: level })}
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
        )}
      </fieldset>
      {!valid && (
        <p role="status">
          {!validCompanies || companies < minCompanies
            ? t(
                `企業数は${minCompanies}〜${maxCompanies}社です。`,
                `每组公司数可设为 ${minCompanies} 至 ${maxCompanies} 家。`,
                `Enter ${minCompanies}–${maxCompanies} companies per group.`,
              )
            : isSize
              ? t(
                  `1グループの人数は${companies}〜${MAX_ROOM_PARTICIPANTS}人です。`,
                  `每组人数可设为 ${companies} 至 ${MAX_ROOM_PARTICIPANTS} 人。`,
                  `Enter ${companies}–${MAX_ROOM_PARTICIPANTS} applicants per group.`,
                )
              : t(
                  "有効なグループ数を入力してください。",
                  "请输入有效的组数。",
                  "Enter a valid group count.",
                )}
        </p>
      )}
      {!validTime && (
        <p role="status">
          {t(
            `制限時間は1〜${MAX_ROUND_SECONDS}秒の整数で入力してください。`,
            `每轮限时请输入 1 至 ${MAX_ROUND_SECONDS} 之间的整数秒。`,
            `Enter a whole number from 1 to ${MAX_ROUND_SECONDS} seconds.`,
          )}
        </p>
      )}
      {plan && !isSize && joined > 0 && plan.groups > joined && (
        <p role="status">
          {t(
            `入室者は${joined}人です。各グループに学生が1人以上入るよう、グループ数を${joined}以下にしてください。`,
            `已入室 ${joined} 人。每组至少需要 1 名学生，最多可分 ${joined} 组。`,
            `Each group needs at least one student. With ${joined} joined, choose at most ${joined} ${joined === 1 ? "group" : "groups"}.`,
          )}
        </p>
      )}
      <div className="matching-actions">
        <button
          type="submit"
          className="button secondary"
          disabled={busy || !setting || status === "saving"}
        >
          {t("設定を保存", "保存设置", "Save settings")}
        </button>
        <button
          type="button"
          className="button primary"
          disabled={busy || !ready}
          onClick={() => {
            if (!setting || !ready || busy || !plan) return;
            if (
              !window.confirm(
                t(
                  "入室 " +
                    joined +
                    "人・" +
                    plan.groups +
                    "グループ・ロボット " +
                    plan.robots +
                    "体で開始しますか？",
                  "已入室 " +
                    joined +
                    " 人，分 " +
                    plan.groups +
                    " 组，补 " +
                    plan.robots +
                    " 个机器人，确认开始？",
                  "Start with " +
                    joined +
                    " participants, " +
                    plan.groups +
                    " groups and " +
                    plan.robots +
                    " bots?",
                ),
              )
            )
              return;
            // Start writes these settings atomically. Only the demo needs a
            // separate local write before leaving the setup screen.
            if (roomRevision === undefined) saving.flush();
            else saving.cancel();
            void onStart(setting);
          }}
        >
          {fixedCapacity === undefined
            ? t("グループ分けして開始", "分组并开始", "Group and start")
            : t("実験を開始", "开始实验", "Start experiment")}
        </button>
        <span role="status" className={styles.saveStatus}>
          {setting &&
            (status === "saved"
              ? t("保存済み", "已保存", "Saved")
              : status === "pending" || status === "saving"
                ? t("保存中…", "保存中…", "Saving…")
                : null)}
        </span>
      </div>
      {conflict && (
        <div className="matching-actions" role="alert">
          {t(
            "別の画面で設定が変更されました。",
            "其他页面已修改设置。",
            "Settings changed in another window.",
          )}
          <button
            type="button"
            className="button secondary small-button"
            onClick={() => window.location.reload()}
          >
            {t("再読み込み", "刷新", "Reload")}
          </button>
        </div>
      )}
      {status === "failed" && (
        <p className="error-message" role="alert">
          {t(
            "設定を保存できませんでした。もう一度保存してください。",
            "设置未保存，请重新保存。",
            "Settings could not be saved. Try saving again.",
          )}
        </p>
      )}
    </form>
  );
}
