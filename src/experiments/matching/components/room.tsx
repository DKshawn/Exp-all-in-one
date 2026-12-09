"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Header } from "@/components/shell";
import { CopyJoinLinkButton } from "@/components/copy-join-link-button";
import { useExperimentLanguage } from "@/components/experiment-language";
import { api, errorMessage } from "@/lib/client";
import { roomApiHref, type RoomSession } from "@/lib/room-session";
import {
  studentJoinHref,
  teacherReentryHref,
  teacherSetupHref,
} from "@/lib/room-navigation";
import { translator } from "@/lib/ui-language";
import type { ApplicantView, View } from "../model";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import { RobotParticipant } from "../robot/participant";
import { RobotTeacher } from "../robot/teacher";
import type { RobotEvent } from "../robot/protocol";
import type { Ranking } from "../engine";
import { ApplicantPanel, TeacherPanel } from "./panels";
import styles from "./room.module.css";

export function MatchingRoom({
  code,
  role,
  teacherTools,
}: {
  code: string;
  role: RoomSession;
  teacherTools?: React.ReactNode;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const [view, setView] = useState<View | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const version = useRef(0),
    url = roomApiHref(code, role, "/matching");
  const finished = view?.phase === "finished";
  useEffect(() => {
    if (finished) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let reference: ApplicantView | undefined;
    async function poll() {
      const start = version.current;
      try {
        const pollUrl = reference
          ? url +
            "&knownPayoffTable=" +
            reference.market +
            "-" +
            reference.applicant
          : url;
        const next = await api<View>(pollUrl, undefined, controller.signal);
        if (!controller.signal.aborted && start === version.current) {
          // Once assigned, a seat keeps the same payoff table and priorities.
          if (
            "applicant" in next &&
            (next.informationLevel === "full" ||
              (next.study && next.study.condition !== "own")) &&
            next.phase !== "waiting"
          ) {
            if (next.fullInformation || next.matrix) reference = next;
            else if (
              reference?.market === next.market &&
              reference.applicant === next.applicant
            ) {
              next.fullInformation = reference.fullInformation;
              next.matrix = reference.matrix;
              next.companies = reference.companies;
              next.publishedLottery = reference.publishedLottery;
            }
          }
          setView(next);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(errorMessage(e));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 2500);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, finished]);
  async function post(body: object) {
    if (busy) return;
    setBusy(true);
    setError("");
    version.current++;
    try {
      await api(url, body);
      const next = await api<View>(url);
      version.current++;
      setView(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const act = (action: "start" | "finish" | "submit", report?: Ranking) =>
    post({
      action,
      report,
      round: view && view.variant !== "robot" ? view.study?.round : undefined,
    });
  const download = (
    <a
      className="button secondary small-button"
      download
      href={roomApiHref(code, "teacher", "/matching/export")}
    >
      {t("CSVを保存", "下载 CSV", "Download CSV")}
    </a>
  );
  return (
    <div className={styles.frame}>
      <Header homeHref={role === "teacher" ? teacherSetupHref(code) : "/"} />
      <main className={styles.room} lang={lang}>
        <h1
          className={view?.role === "teacher" ? styles.studyHeading : undefined}
        >
          {view?.role === "teacher"
            ? MATCHING_VARIANT_LABELS[lang][view.variant ?? "chen"]
            : "Matching"}
        </h1>
        <div className="matching-actions">
          <strong>
            {t("ルーム", "房间", "Room")} {code}
          </strong>
          {role === "teacher" && view?.phase === "waiting" && (
            <CopyJoinLinkButton href={studentJoinHref(code)} lang={lang} />
          )}
        </div>
        {error && (
          <div role="alert" className="error-message">
            {error}{" "}
            <Link
              className="button secondary small-button"
              href={
                role === "teacher"
                  ? teacherReentryHref(code)
                  : studentJoinHref(code)
              }
            >
              {t("再入室", "重新入室", "Re-enter")}
            </Link>
          </div>
        )}
        {view?.role === "teacher" && teacherTools}
        {!view && !error && (
          <p role="status">{t("読み込み中…", "加载中…", "Loading…")}</p>
        )}
        {view?.variant === "robot" &&
          (view.role === "teacher" ? (
            <RobotTeacher
              v={view}
              busy={busy}
              command={(action, grouping) => post({ action, grouping })}
              forceGroup={(group) => post({ action: "force_group", group })}
              download={download}
            />
          ) : (
            <RobotParticipant
              key={view.participant.version}
              state={view.participant}
              phase={view.phase}
              busy={busy}
              send={(event: RobotEvent) =>
                void post({
                  action: "robot",
                  version: view.participant.version,
                  event,
                })
              }
            />
          ))}
        {view?.variant !== "robot" && view?.role === "student" && (
          <ApplicantPanel
            key={view.study?.round}
            v={view}
            busy={busy}
            submit={(r) => void act("submit", r)}
          />
        )}
        {view?.variant !== "robot" && view?.role === "teacher" && (
          <TeacherPanel
            v={view}
            busy={busy}
            command={(action, grouping) => post({ action, grouping })}
            download={download}
          />
        )}
      </main>
    </div>
  );
}
