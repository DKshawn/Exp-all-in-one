"use client";
import {
  useStudentSignals,
  useStudentStore,
} from "@/components/student-recovery";
import { useDemoStep } from "@/components/series-step";
import { useSeriesCode } from "@/components/series-room";
import { StudentDownloads } from "@/components/student-downloads";
import { useEffect, useRef } from "react";
import type { DemoSelection } from "../demo";
import Link from "next/link";
import { Header } from "@/components/shell";
import { mountPgg } from "./room-client";
import "./room.css";
import "./tour.css";
export function PggRoom({
  code = "",
  role,
  selection,
  onRestart,
}:
  | {
      onRestart?: never;
      role: "student" | "teacher";
      code: string;
      selection?: never;
    }
  | {
      onRestart?: () => void;
      role: "demo";
      code?: never;
      selection: DemoSelection;
    }) {
  const studentStore = useStudentStore();
  const { notice, report } = useStudentSignals("pgg");
  const series = useSeriesCode();
  const step = useDemoStep();
  const onPilotDone = step?.onPilotDone;
  const deferDemoPayment = step?.deferPayment;
  const demoSession = useRef({ code: "" });
  const restart = useRef(onRestart);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (root.current)
      return mountPgg(root.current, {
        code,
        role,
        studentStore,
        report,
        selection,
        series,
        onPilotDone,
        deferDemoPayment,
        onRestart: restart.current,
        demoSession: restart.current ? demoSession.current : undefined,
      });
  }, [
    studentStore,
    report,
    code,
    role,
    selection,
    series,
    onPilotDone,
    deferDemoPayment,
  ]);
  return (
    <>
      {role !== "demo" && (
        <Header>
          {role === "teacher" && <StudentDownloads code={code} individual />}
          <Link
            className="button secondary small-button"
            href={role === "teacher" ? "/teacher" : "/"}
          >
            {role === "teacher" ? "教員トップ" : "入室画面"}
          </Link>
        </Header>
      )}
      <div className="pgg-surface" key={code + role} ref={root}>
        <main>
          <a
            className="button secondary small-button"
            id="participation"
            href="#participation"
            hidden
          >
            参加情報
          </a>
          <p id="mode"></p>
          {role !== "teacher" && notice}
          <article id="view" aria-label="実験画面"></article>
          {role !== "student" && (
            <>
              <details
                id="groupMonitor"
                className="panel group-monitor"
                open
                hidden
              >
                <summary
                  className="button secondary small-button"
                  id="rosterTitle"
                >
                  参加者の進捗
                </summary>
                <div className="filter-field" id="rosterFilter" hidden>
                  <label id="liveGroup-label" htmlFor="liveGroup">
                    グループ
                  </label>
                  <select className="grid-select" id="liveGroup"></select>
                </div>
                <div
                  className="monitor-table"
                  role="region"
                  tabIndex={0}
                  aria-labelledby="rosterTitle"
                  id="liveMembers"
                ></div>
              </details>
              <section
                id="dashboard"
                className="panel dashboard"
                aria-labelledby="resultsTitle"
                hidden
              >
                <div className="monitor-heading">
                  <h2 id="resultsTitle">ラウンド別結果</h2>
                  <div className="monitor-filters">
                    <div className="filter-field">
                      <label id="dashboardRound-label" htmlFor="dashboardRound">
                        ラウンド
                      </label>
                      <select
                        className="grid-select"
                        id="dashboardRound"
                      ></select>
                    </div>
                    <div className="filter-field">
                      <label id="dashboardGroup-label" htmlFor="dashboardGroup">
                        グループ
                      </label>
                      <select
                        className="grid-select"
                        id="dashboardGroup"
                      ></select>
                    </div>
                  </div>
                </div>
                <dl className="metrics" id="dashboardStats"></dl>
                <div
                  id="dashboardResults"
                  className="monitor-table"
                  tabIndex={0}
                  role="region"
                  aria-labelledby="resultsTitle"
                ></div>
              </section>
            </>
          )}
          <p id="error" role="alert"></p>
        </main>
        <dialog
          id="confirmation"
          aria-labelledby="confirmTitle"
          aria-describedby="confirmDetail"
        >
          <form method="dialog">
            <h2 id="confirmTitle"></h2>
            <p id="confirmDetail"></p>
            <div className="dialog-actions">
              <button value="cancel" className="secondary" autoFocus>
                戻る
              </button>
              <button id="confirmAction" value="confirm"></button>
            </div>
          </form>
        </dialog>
      </div>
    </>
  );
}
