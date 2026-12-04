"use client";
import { useEffect, useRef } from "react";
import { DemoSelectionLink } from "@/components/demo-selection-link";
import { DEMO_TEACHER_HREFS } from "@/lib/demo-navigation";
import Link from "next/link";
import { Header } from "@/components/shell";
import { mountPgg } from "./room-client";
import "./room.css";
export function PggRoom({
  code = "",
  role,
}: {
  code?: string;
  role: "student" | "teacher" | "demo";
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (root.current) return mountPgg(root.current, { code, role });
  }, [code, role]);
  return (
    <>
      <Header
        demoLabel={role === "demo" ? "DEMOモード" : undefined}
        demoExitHref={DEMO_TEACHER_HREFS.pgg}
        leading={role === "demo" ? <DemoSelectionLink /> : undefined}
      >
        {role !== "demo" && (
          <Link
            className="button secondary small-button"
            href={role === "teacher" ? "/teacher" : "/"}
          >
            {role === "teacher" ? "教員トップ" : "入室画面"}
          </Link>
        )}
      </Header>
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
          <article id="view" aria-label="実験画面"></article>
          <section id="groupMonitor" className="panel group-monitor" hidden>
            <div className="monitor-heading">
              <h2 id="rosterTitle">参加者の割り当て</h2>
              <label>
                グループ<select id="liveGroup"></select>
              </label>
            </div>
            <div
              className="monitor-table"
              role="region"
              tabIndex={0}
              aria-labelledby="rosterTitle"
              id="liveMembers"
            ></div>
          </section>
          <p id="error" role="alert"></p>
        </main>
        <dialog
          id="dashboard"
          className="dashboard"
          aria-labelledby="dashboardTitle"
        >
          <div className="monitor-heading">
            <h2 id="dashboardTitle">Dashboard</h2>
            <form method="dialog">
              <button className="secondary" autoFocus>
                閉じる
              </button>
            </form>
          </div>
          <dl className="metrics" id="dashboardStats"></dl>
          <div className="monitor-heading">
            <h3 id="resultsTitle">ラウンド別結果</h3>
            <div className="monitor-filters">
              <label>
                ラウンド<select id="dashboardRound"></select>
              </label>
              <label>
                グループ<select id="dashboardGroup"></select>
              </label>
            </div>
          </div>
          <div
            id="dashboardResults"
            className="monitor-table"
            tabIndex={0}
            role="region"
            aria-labelledby="resultsTitle"
          ></div>
        </dialog>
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
