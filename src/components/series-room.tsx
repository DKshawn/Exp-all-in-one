"use client";
import { FileArchive } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, errorMessage } from "@/lib/client";
import { onRoomResume, retryDelay, timedRequest } from "@/lib/room-connection";
import {
  studentReentryHref,
  teacherReentryHref,
  teacherRoomHref,
} from "@/lib/room-navigation";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";
import { ConfirmDialog } from "./confirm-dialog";

const SeriesContext = createContext<{ code: string; bar: ReactNode } | null>(
  null,
);
export function useSeriesCode() {
  return useContext(SeriesContext)?.code;
}
export function PublicRoomCode({ code }: { code: string }) {
  return useSeriesCode() ?? code;
}
export function SeriesHeader() {
  return useContext(SeriesContext)?.bar ?? null;
}

function SeriesCsvButton({
  code,
  count,
  onError,
}: {
  code: string;
  count: number;
  onError: (message: string) => void;
}) {
  const t = translator(useExperimentLanguage());
  const [step, setStep] = useState(0);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    onError("");
    setStep(1);
    try {
      const { seriesCsvZip } = await import("@/lib/series-csv");
      const blob = await seriesCsvZip(code, controller.signal, setStep);
      if (controller.signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "series-" + code + "-csv.zip";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
      if (!controller.signal.aborted)
        onError(
          e instanceof ApiError && [401, 403].includes(e.status)
            ? t(
                "教員として再入室してください。",
                "请以教师身份重新入室。",
                "Re-enter the room as a teacher.",
              )
            : t(
                "CSV を一括保存できませんでした。もう一度お試しください。",
                "未能打包全部 CSV，请重试。",
                "Could not download all CSVs. Please try again.",
              ),
        );
    } finally {
      pending.current = null;
      setStep(0);
    }
  }

  return (
    <button
      className="button secondary small-button"
      type="button"
      disabled={step > 0}
      aria-live="polite"
      onClick={download}
    >
      <FileArchive size={15} aria-hidden="true" />
      {step
        ? t("ZIP 作成中", "正在打包", "Creating ZIP") +
          " " +
          step +
          " / " +
          count
        : t(
            "全実験のデータを一括保存",
            "下载全部实验 CSV",
            "Download all CSVs",
          )}
    </button>
  );
}

type Props = {
  code: string;
  position: number;
  count: number;
  teacher?: { titles: string[]; viewing: number };
  children: ReactNode;
};
export function SeriesRoom({
  code,
  position,
  count,
  teacher,
  children,
}: Props) {
  const t = translator(useExperimentLanguage());
  const [connected, setConnected] = useState(false);
  const [expired, setExpired] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const role = teacher ? "teacher" : "student";
  const path = "/api/rooms/" + code + "/series?session=" + role;
  const viewing = teacher?.viewing ?? position;
  const current = position === viewing;
  const next = t("次の実験へ", "进入下一个实验", "Next experiment");
  const reentry = teacher ? teacherReentryHref(code) : studentReentryHref(code);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;
    let failures = 0;
    let known = -1;
    async function refresh() {
      clearTimeout(timer);
      active?.abort();
      const controller = (active = new AbortController());
      try {
        const state = await timedRequest<{ position: number }>(
          path + "&position=" + known,
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (state.position !== position) {
          window.location.reload();
          return;
        }
        known = position;
        failures = 0;
        setRetrying(false);
        setExpired(false);
        setConnected(true);
        if (position < count - 1)
          timer = setTimeout(refresh, 3000 + Math.random() * 500);
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          setExpired(true);
          return;
        }
        setRetrying(true);
        timer = setTimeout(refresh, retryDelay(failures++));
      }
    }
    const stop = onRoomResume(refresh);
    void refresh();
    return () => {
      stop();
      clearTimeout(timer);
      active?.abort();
    };
  }, [path, position, count]);
  if (expired)
    return (
      <main className="narrow-main">
        <a className="button primary" href={reentry}>
          {t("再入室", "重新入室", "Re-enter")}
        </a>
      </main>
    );
  const status = retrying
    ? t("再接続中…", "正在重新连接…", "Reconnecting…")
    : t("接続中…", "正在连接…", "Connecting…");
  if (!connected)
    return (
      <main className="narrow-main" role="status">
        {status}
      </main>
    );
  const bar = (
    <nav
      className="series-bar"
      aria-label={t("実施順", "实验顺序", "Experiment order")}
    >
      <div className="series-bar-group">
        <strong>
          {t("実験", "实验", "Experiment")} {viewing + 1} / {count}
        </strong>
        {!current && <span>{t("閲覧のみ", "仅查看", "View only")}</span>}
        {retrying && <span role="status">{status}</span>}
      </div>
      {teacher && (
        <div className="series-bar-group">
          <SeriesCsvButton code={code} count={count} onError={setError} />
          {position > 0 &&
            teacher.titles.slice(0, position + 1).map((title, index) =>
              index === viewing ? null : (
                <a
                  key={index}
                  className="button secondary small-button"
                  title={title}
                  href={
                    teacherRoomHref(code) +
                    (index === position ? "" : "&part=" + index)
                  }
                >
                  {index === position
                    ? t("実施中に戻る", "返回当前实验", "Current experiment")
                    : t("実験 ", "实验 ", "Experiment ") + (index + 1)}
                </a>
              ),
            )}
          {current && position < count - 1 && (
            <button
              type="button"
              className="button primary small-button"
              onClick={() => {
                setError("");
                setConfirming(true);
              }}
            >
              {next}
            </button>
          )}
        </div>
      )}
      {error && (
        <span role="alert" className="error-message">
          {error}
        </span>
      )}
      {confirming && teacher && (
        <ConfirmDialog
          title={next}
          message={t(
            "次は「" +
              teacher.titles[position + 1] +
              "」です。全員が移動します。未開始の実験はスキップされ、前の実験には戻せません。",
            "下一项是“" +
              teacher.titles[position + 1] +
              "”。全班将一起切换。尚未开始的实验会跳过，切换后无法让全班退回。",
            "Next is “" +
              teacher.titles[position + 1] +
              "”. Everyone moves together. An unstarted experiment will be skipped. You cannot move the class back.",
          )}
          confirmLabel={next}
          cancelLabel={t("戻る", "取消", "Cancel")}
          pendingLabel={t("移動中…", "切换中…", "Switching…")}
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            try {
              await api(path, { position });
              window.location.reload();
            } catch (e) {
              setError(
                e instanceof ApiError && e.code === "SERIES_RUNNING"
                  ? t(
                      "現在の実験を終了してから次に進んでください。",
                      "请先结束当前实验，再切换。",
                      "End the current experiment before switching.",
                    )
                  : errorMessage(e),
              );
              setConfirming(false);
            }
          }}
        />
      )}
    </nav>
  );
  return (
    <SeriesContext.Provider value={{ code, bar }}>
      {children}
    </SeriesContext.Provider>
  );
}
