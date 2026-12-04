"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useExperimentLanguage } from "@/components/experiment-language";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
import { translator } from "@/lib/ui-language";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { MAX_MARKETS } from "../model";
import { MECHANISMS } from "../engine";
import { mechanismName } from "./labels";
import styles from "./room.module.css";

export function MatchingSetup({ ready }: { ready: boolean }) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <section className={`panel ${styles.setup}`} lang={lang}>
      <h1>Matching</h1>
      <p>
        {t(
          "1市場につき応募者3人と企業3社。各社が1人を採用します。",
          "每个市场有三名应聘者和三家公司，每家公司录用一人。",
          "Each market has three applicants and three companies with one job each.",
        )}
      </p>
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
              {
                title: data.get("title"),
                password: data.get("password"),
                groups: Number(data.get("groups")),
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
        <label className="field">
          {t("市場数", "市场数", "Markets")}
          <input
            type="number"
            name="groups"
            min={1}
            max={MAX_MARKETS}
            step={1}
            defaultValue={1}
            required
          />
        </label>
        <label className="field">
          {t("採用方式", "录用机制", "Hiring mechanism")}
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
            "無作為割付では3市場ごとに全方式を1回ずつ実施します。",
            "随机分配时，每三个市场各使用一次 Boston、DA 和 TTC。",
            "With random assignment, each block of three markets uses each mechanism once.",
          )}
        </p>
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
