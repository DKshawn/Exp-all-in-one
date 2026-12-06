"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useExperimentLanguage } from "@/components/experiment-language";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
import { translator } from "@/lib/ui-language";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { VariantField, RobotFields } from "../robot/fields";
import type { MatchingVariant } from "../variant-labels";
import {
  DEFAULT_ROUNDS_PER_STRUCTURE,
  robotRunConfig,
  type RobotSetup,
} from "../robot/protocol";
import { MECHANISMS } from "../engine";
import { mechanismName, SELECTION_TITLE } from "./labels";
import styles from "./room.module.css";

export function MatchingSetup({ ready }: { ready: boolean }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    router = useRouter();
  const [variant, setVariant] = useState<MatchingVariant>("chen"),
    [config, setConfig] = useState<RobotSetup>({
      size: "balanced",
      feedback: false,
      roundsPerStructure: DEFAULT_ROUNDS_PER_STRUCTURE,
    });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <section className={`panel ${styles.setup}`} lang={lang}>
      <h1>{t(...SELECTION_TITLE)}</h1>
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
                    ...robotRunConfig(config),
                  }
                : {
                    title: data.get("title"),
                    password: data.get("password"),
                    grouping: "attendance",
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
                "各自が1社を担当します。教授の実験計画は60ラウンド（各条件20回）です。",
                "每人代表一家公司。教授的原方案为 60 轮，每种条件 20 轮。",
                "Each person runs one firm. The original design uses 60 rounds, 20 per condition.",
              )}
            </p>
          </>
        ) : (
          <>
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
