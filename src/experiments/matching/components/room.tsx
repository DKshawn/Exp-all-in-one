"use client";
import { useSeriesCode } from "@/components/series-room";
import { StudentDownloads } from "@/components/student-downloads";
import Link from "next/link";
import { Header } from "@/components/shell";
import { CopyJoinLinkButton } from "@/components/copy-join-link-button";
import { useExperimentLanguage } from "@/components/experiment-language";
import { api } from "@/lib/client";
import { roomApiHref, type RoomSession } from "@/lib/room-session";
import {
  studentJoinHref,
  studentReentryHref,
  teacherReentryHref,
  teacherSetupHref,
} from "@/lib/room-navigation";
import { translator } from "@/lib/ui-language";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import { RobotParticipant } from "../robot/participant";
import { RobotTeacher } from "../robot/teacher";
import { Downloads, Observer } from "../observations/client";
import type { RobotEvent } from "../robot/protocol";
import { ApplicantHeader, ApplicantPanel, TeacherPanel } from "./panels";
import { useRoomSync } from "./use-room-sync";
import { RunControl } from "./run-control";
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
  const publicCode = useSeriesCode() ?? code;
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const url = roomApiHref(code, role, "/matching");
  const { view, busy, notice, submittedRound, error, post } = useRoomSync(url);
  const guard = {
    expectedControl: view?.controls?.revision ?? 0,
    joined: view?.joined ?? 0,
    settingsRevision:
      view && "settingsRevision" in view ? view.settingsRevision : undefined,
  };
  const applicant = view?.role === "student" && view.variant !== "robot";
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
      <Header
        homeHref={role === "teacher" ? teacherSetupHref(publicCode) : "/"}
      >
        {role === "teacher" && view?.role === "teacher" && (
          <StudentDownloads code={code} />
        )}
      </Header>
      <main className={styles.room} lang={lang}>
        {applicant ? (
          <ApplicantHeader
            code={publicCode}
            progress={
              notice === "processing" || notice === "checking"
                ? notice
                : undefined
            }
            submittedRound={submittedRound}
          />
        ) : (
          <>
            <h1
              className={
                view?.role === "teacher" ? styles.studyHeading : undefined
              }
            >
              {view?.role === "teacher"
                ? MATCHING_VARIANT_LABELS[lang][view.variant ?? "chen"]
                : "Matching"}
            </h1>
            <div className="matching-actions">
              <strong>
                {t("ルーム", "房间", "Room")} {publicCode}
              </strong>
              {role === "teacher" && view?.phase === "waiting" && (
                <CopyJoinLinkButton
                  href={studentJoinHref(publicCode)}
                  lang={lang}
                />
              )}
            </div>
          </>
        )}
        {notice === "connecting" && (
          <p role="status" className={styles.syncNotice}>
            {t("再接続しています…", "正在重新连接…", "Reconnecting…")}
          </p>
        )}
        {notice === "checking" && !applicant && (
          <p role="status" className={styles.syncNotice}>
            {t(
              "操作が反映されたか確認しています…",
              "正在确认操作是否已保存…",
              "Checking whether your action was saved…",
            )}
          </p>
        )}
        {notice === "retry" && (
          <div role="alert" className={`error-message ${styles.syncNotice}`}>
            {t(
              "操作が反映されていません。もう一度お試しください。",
              "操作尚未保存，请重试。",
              "Your action hasn't been saved. Please try again.",
            )}
          </div>
        )}
        {(error || notice === "expired") && (
          <div role="alert" className={`error-message ${styles.syncNotice}`}>
            {error ||
              t(
                "入室情報が変わりました。もう一度入室してください。",
                "入室信息已变更，请重新入室。",
                "Your session has changed. Please re-enter the room.",
              )}{" "}
            <Link
              className="button secondary small-button"
              href={
                role === "teacher"
                  ? teacherReentryHref(publicCode)
                  : studentReentryHref(publicCode)
              }
            >
              {t("再入室", "重新入室", "Re-enter")}
            </Link>
          </div>
        )}
        {view?.role === "teacher" && teacherTools}
        <RunControl
          student={
            view?.role === "student"
              ? view.variant === "robot"
                ? { task: view.participant.version }
                : {
                    task: view.study?.round,
                    forced: view.study?.forced,
                    deadline: view.study?.deadlineAt ?? null,
                    submitted: "report" in view && !!view.report,
                  }
              : undefined
          }
          controls={view?.controls}
          serverNow={view?.serverNow}
          teacher={role === "teacher"}
          running={view?.phase === "running"}
          busy={busy}
          onChange={(action) => void post({ action, ...guard })}
        >
          {!view && !error && !notice && (
            <p role="status">{t("読み込み中…", "加载中…", "Loading…")}</p>
          )}
          {view?.variant === "robot" &&
            view.role === "student" &&
            view.config.kp &&
            view.sessionTag && (
              <Observer
                target={{ code, sessionTag: view.sessionTag }}
                stage={
                  view.phase === "waiting" ? "waiting" : view.participant.stage
                }
                round={view.participant.round}
                version={view.participant.version}
              />
            )}
          {view?.variant === "robot" &&
            (view.role === "teacher" ? (
              <RobotTeacher
                v={view}
                busy={busy}
                command={(action) =>
                  post(action === "finish" ? { action } : { action, ...guard })
                }
                download={
                  <>
                    {download}
                    {view.config.kp && <Downloads code={code} />}
                  </>
                }
              />
            ) : (
              <RobotParticipant
                view={view}
                busy={busy}
                onEvent={(ver, event: RobotEvent) =>
                  post({
                    action: "robot",
                    version: ver,
                    event,
                  })
                }
              />
            ))}
          {applicant && (
            <ApplicantPanel
              key={view.study?.round}
              v={view}
              busy={busy}
              submit={(report) =>
                void post({
                  action: "submit",
                  report,
                  round: view.study?.round,
                })
              }
            />
          )}
          {view?.variant !== "robot" && view?.role === "teacher" && (
            <TeacherPanel
              v={view}
              busy={busy}
              onClock={post}
              onSave={(grouping, revision) =>
                api<void>(
                  url,
                  { action: "configure", grouping, revision },
                  AbortSignal.timeout?.(8000),
                  { keepalive: true },
                )
              }
              command={(action, grouping) =>
                post(
                  action === "finish"
                    ? { action }
                    : { action, grouping, ...guard },
                )
              }
              download={download}
            />
          )}
        </RunControl>
      </main>
    </div>
  );
}
