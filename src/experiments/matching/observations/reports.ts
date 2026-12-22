import { csv } from "@/experiments/double-auction/lib/csv";
import { extraRounds, getScheduleCounts } from "../robot/bank";
import type { RobotConfig, Run } from "../robot/protocol";

export const reports = [
  "session_metadata",
  "interaction_log",
  "practice",
] as const;
export type Report = (typeof reports)[number];
export type Build = { version: string; core: string; kp: string; akl: string };
export function buildInfo(): Build {
  return {
    version: process.env.NEXT_PUBLIC_KOJIMA_REVISION || "unknown",
    core: process.env.NEXT_PUBLIC_KOJIMA_CORE || "",
    kp: process.env.NEXT_PUBLIC_KOJIMA_KP || "",
    akl: process.env.NEXT_PUBLIC_KOJIMA_AKL || "",
  };
}
export type Sample = {
  id: string;
  stage: string;
  round: number;
  version: number;
  started: number;
  elapsed: number;
  device: string;
  width: number;
  height: number;
  touch: number;
  mouse: number;
  keyboard: number;
  pen: number;
  scrolls: number;
  depth: number;
  hidden: number;
  changes: number;
  reload: number;
  offline: number;
  online: number;
};
export type Observation = {
  participant: number;
  sample: Sample;
  build: Build;
  visit: string;
};
type Seat = { participant: number; run: Run };
export function reportCsv(
  kind: Report,
  room: string,
  config: RobotConfig,
  seats: Seat[],
  logs: Observation[],
) {
  const prefix = ["room", "participant"];
  if (kind === "practice")
    return csv([
      [
        ...prefix,
        "practice_round",
        "market_id",
        "score_cutoff",
        "cutoff_reject_all",
        "matched_id",
        "payoff",
        "move_count",
        "rt_ms",
      ],
      ...seats.flatMap(({ participant, run }) =>
        run.practiceRecords.map((p, i) => [
          room,
          participant,
          i + 1,
          p.marketId,
          typeof p.cutoff === "number" ? p.cutoff : null,
          Number(p.cutoff === "reject_all"),
          p.matchedId,
          p.payoff,
          p.moveCount,
          p.rtMs,
        ]),
      ),
    ]);
  const visits = new Map<number, Set<string>>();
  const builds = new Map<number, Map<string, Build>>();
  for (const { participant, visit, build } of logs) {
    if (!visits.has(participant)) visits.set(participant, new Set());
    visits.get(participant)!.add(visit);
    if (!builds.has(participant)) builds.set(participant, new Map());
    builds.get(participant)!.set(JSON.stringify(build), build);
  }
  if (kind === "interaction_log")
    return csv([
      [
        ...prefix,
        "round",
        "stage",
        "state_version",
        "segment_id",
        "client_started_utc",
        "elapsed_ms",
        "device_type",
        "viewport_width",
        "viewport_height",
        "input_method",
        "touch_count",
        "mouse_count",
        "keyboard_count",
        "pen_count",
        "scroll_events",
        "max_scroll_depth_pct",
        "page_hidden_ms",
        "visibility_change_count",
        "reload_count",
        "offline_events",
        "online_events",
        "experiment_version",
      ],
      ...logs.map(({ participant, sample: s, build }) => [
        room,
        participant,
        s.stage === "block_intro" || s.stage === "extension_notice"
          ? s.round + 1
          : s.stage === "done"
            ? null
            : s.round || null,
        s.stage,
        s.version,
        s.id,
        new Date(s.started).toISOString(),
        s.elapsed,
        s.device,
        s.width,
        s.height,
        (["touch", "mouse", "keyboard", "pen"] as const)
          .filter((k) => s[k])
          .join("|"),
        s.touch,
        s.mouse,
        s.keyboard,
        s.pen,
        s.scrolls,
        s.depth,
        s.hidden,
        s.changes,
        s.reload,
        s.offline,
        s.online,
        build.version,
      ]),
    ]);
  return csv([
    [
      ...prefix,
      "extension_mode",
      "planned_rounds",
      "show_payment",
      "core_completed",
      "extension_completed",
      "completed_rounds",
      "last_submitted_round",
      "stage",
      "observed_sessions",
      "observed_reentries",
      "experiment_version",
      "core_sha256",
      "kp_sha256",
      "akl_sha256",
      "config_json",
    ],
    ...seats.map(({ participant, run: r }) => {
      const core = getScheduleCounts(r.schedule, true, true).totalRounds,
        extra = extraRounds(r.regularityExtension),
        n = r.records.length;
      const count = visits.get(participant)?.size ?? 0;
      const info = Array.from(builds.get(participant)?.values() ?? []);
      const field = (k: keyof Build) =>
        Array.from(new Set(info.map((v) => v[k]))).join("|");
      return [
        room,
        participant,
        r.regularityExtension === true
          ? "regularity"
          : r.regularityExtension || "none",
        core + extra,
        Number(config.showPayment),
        Number(n >= core),
        extra ? Number(n >= core + extra) : null,
        n,
        r.records.at(-1)?.round,
        r.stage,
        count,
        count ? count - 1 : null,
        field("version"),
        field("core"),
        extra ? field("kp") : null,
        r.regularityExtension === "regularity+akl" ? field("akl") : null,
        JSON.stringify(config),
      ];
    }),
  ]);
}
