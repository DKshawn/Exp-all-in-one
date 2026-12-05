"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useExperimentLanguage } from "@/components/experiment-language";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
import { translator } from "@/lib/ui-language";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { VariantField, RobotFields, type Variant } from "../robot/fields";
import type { RobotConfig } from "../robot/protocol";
import { GroupingField } from "./grouping-field";
import { ProfileField } from "./profile-field";
import { DEFAULT_COMPANY_COUNT, type Profile } from "../design";
import { maxMarkets } from "../model";
import { MECHANISMS } from "../engine";
import { MATCHING_VARIANT_LABELS, mechanismName } from "./labels";
import styles from "./room.module.css";

export function MatchingSetup({ ready }: { ready: boolean }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    router = useRouter();
  const [variant, setVariant] = useState<Variant>("chen"),
    [config, setConfig] = useState<RobotConfig>({
      size: "balanced",
      feedback: false,
    });
  const [profile, setProfile] = useState<Profile>("formal");
  const [companyCount, setCompanyCount] = useState(
    String(DEFAULT_COMPANY_COUNT),
  );
  const [attendance, setAttendance] = useState(true);
  const byAttendance = profile === "practice" && attendance;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <section className={`panel ${styles.setup}`} lang={lang}>
      <h1>
        {variant === "robot" ? MATCHING_VARIANT_LABELS.robot : "Matching"}
      </h1>
      <form
        className="join-form"
        method="post"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          const data = new FormData(e.currentTarget);
          try {
            const { code } = await api<{ code: string }>(
              "/api/matching/rooms",
              variant === "robot"
                ? {
                    variant,
                    title: data.get("title"),
                    password: data.get("password"),
                    ...config,
                  }
                : {
                    profile,
                    ...(profile === "formal" && {
                      companyCount: Number(companyCount),
                    }),
                    title: data.get("title"),
                    password: data.get("password"),
                    ...(byAttendance
                      ? { grouping: "attendance" }
                      : { groups: Number(data.get("groups")) }),
                    treatment: data.get("treatment"),
                  },
            );
            router.push(teacherRoomHref(code));
          } catch (e) {
            setError(errorMessage(e));
            setBusy(false);
          }
        }}
      >
        <VariantField value={variant} change={setVariant} />
        <label className="field">
          {t("ルーム名", "房间名", "Room name")}
          <input name="title" defaultValue="Matching" maxLength={60} required />
        </label>
        <label className="field">
          {t("再入室用パスワード", "教师重入密码", "Room password")}
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
          <TeacherPasswordHelp language={lang} />
        </label>
        {variant === "robot" ? (
          <>
            <RobotFields config={config} change={setConfig} />
            <p className="field-help">
              {t(
                "各自が1社を担当します。3条件を各20回、計60回実施します。",
                "每人独自代表一家公司，三种条件各 20 轮，共 60 轮。",
                "Each person runs one firm independently, playing 20 rounds in each of three conditions.",
              )}
            </p>
          </>
        ) : (
          <>
            <ProfileField
              profile={profile}
              onChange={setProfile}
              companyCount={companyCount}
              onCompanyCountChange={setCompanyCount}
            />
            {profile === "practice" && (
              <GroupingField attendance={attendance} change={setAttendance} />
            )}
            {byAttendance ? (
              <p className="field-help">
                {t(
                  "入室後に3人ずつに分け、最後の組の空席はロボットが担当します。",
                  "入室后每三人一组，最后一组的空位由机器人补齐。",
                  "Group arrivals in threes. Robots fill any empty seats in the last group.",
                )}
              </p>
            ) : (
              <label className="field">
                {t("グループ数", "组数", "Groups")}
                <input
                  type="number"
                  name="groups"
                  min={1}
                  max={maxMarkets(profile)}
                  step={1}
                  defaultValue={1}
                  required
                />
              </label>
            )}
            <label className="field">
              {t("アルゴリズム", "匹配机制", "Matching mechanism")}
              <select name="treatment" defaultValue="boston">
                {[...MECHANISMS, "balanced" as const].map((m) => (
                  <option key={m} value={m}>
                    {mechanismName(m, lang)}
                  </option>
                ))}
              </select>
            </label>
            <p className="field-help">
              {t(
                "無作為割付では、3グループごとに Boston、DA、TTC を1つずつ割り当てます。",
                "随机分配时，每三组分别采用 Boston、DA 和 TTC。",
                "With random assignment, each block of three groups uses each mechanism once.",
              )}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <button className="button primary" disabled={!ready || busy}>
          {t("ルームを作成", "创建房间", "Create room")}
        </button>
      </form>
    </section>
  );
}
