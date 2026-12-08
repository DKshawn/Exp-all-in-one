"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useExperimentLanguage } from "@/components/experiment-language";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
import {
  AiAdmissionFields,
  readAiAdmission,
} from "@/components/ai-room-admission";
import type { AiSetup } from "@/lib/ai-console";
import { translator } from "@/lib/ui-language";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { VariantField, RobotFields } from "../robot/fields";
import { DEFAULT_MARKET_PARAMETERS, STRUCTURES } from "../robot/market";
import type { MatchingVariant } from "../variant-labels";
import {
  DEFAULT_ROUNDS_PER_STRUCTURE,
  DEFAULT_SCORING_CONFIG,
  robotRunConfig,
  type RobotSetup,
} from "../robot/protocol";
import { DEFAULT_RISK_CONFIG } from "../robot/tasks";
import { SELECTION_TITLE } from "./labels";
import styles from "./room.module.css";

export function MatchingSetup({
  ready,
  aiConfig,
}: {
  ready: boolean;
  aiConfig?: AiSetup;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    router = useRouter();
  const [variant, setVariant] = useState<MatchingVariant>("chen"),
    [config, setConfig] = useState<RobotSetup>({
      size: "balanced",
      structures: [...STRUCTURES],
      feedback: false,
      feedbackMode: "actual",
      scoring: DEFAULT_SCORING_CONFIG,
      riskTask: DEFAULT_RISK_CONFIG,
      roundTimeLimitSec: null,
      practiceEnabled: true,
      roundsPerStructure: DEFAULT_ROUNDS_PER_STRUCTURE,
      marketParameters: DEFAULT_MARKET_PARAMETERS,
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
            const ai = aiConfig ? readAiAdmission(data) : undefined;
            const { code } = await api<{ code: string }>(
              "/api/matching/rooms",
              variant === "robot"
                ? {
                    variant,
                    title: data.get("title"),
                    password: data.get("password"),
                    ...robotRunConfig(config),
                    ai,
                  }
                : {
                    title: data.get("title"),
                    password: data.get("password"),
                    grouping: "attendance",
                    ai,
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
        {variant === "robot" && (
          <>
            <RobotFields config={config} change={setConfig} />
            <p className="field-help">
              {config.humanGroupSize !== undefined
                ? t(
                    "同じグループの各社が提出すると採用が決まります。最後のグループは入室した人数で実施します。",
                    "同组公司全部提交后统一匹配。末组按实际人数运行。",
                    "Each group matches once every firm submits. The last group uses its actual attendance.",
                  )
                : t(
                    "各自が1社を担当します。教授の実験計画は60ラウンド（各条件20回）です。",
                    "每人代表一家公司。教授的原方案为 60 轮，每种条件 20 轮。",
                    "Each person runs one firm. The original design uses 60 rounds, 20 per condition.",
                  )}
            </p>
          </>
        )}
        {aiConfig && (
          <AiAdmissionFields
            config={aiConfig}
            disabled={busy}
            language={lang}
          />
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
