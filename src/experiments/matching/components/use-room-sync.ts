import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/lib/client";
import {
  onRoomResume,
  retryDelay,
  temporary,
  timedRequest,
} from "@/lib/room-connection";
import type { ApplicantView, View } from "../model";
import type { Ranking } from "../engine";
import type { GroupingUpdate } from "../grouping";
import type { ClockCommand } from "../round-clock";
import type { RobotEvent } from "../robot/protocol";
import { useSubmissionReceipt } from "./use-submission-receipt";

type Command =
  | ClockCommand
  | { action: "finish" }
  | ({
      action: "start" | "cancelStart" | "pause" | "resume";
      grouping?: GroupingUpdate;
    } & import("../control").Guard)
  | { action: "submit"; report: Ranking; round?: number }
  | { action: "robot"; version: number; event: RobotEvent };

type Snapshot = View & { sessionTag?: string };
type Notice =
  "connecting" | "processing" | "checking" | "retry" | "expired" | null;

const pollMs = 2500;

// The server checks the participant's Chen round or Kojima version.
// A lost acknowledgement must never carry a choice into a later step.
function stillOpen(view: View, command: Command) {
  switch (command.action) {
    case "cancelClose":
    case "extend":
    case "advance":
      return (
        view.variant !== "robot" &&
        view.phase === "running" &&
        view.study?.round === command.round &&
        (view.study.deadlineAt ?? null) === command.deadlineAt
      );
    case "submit":
      return (
        "applicant" in view &&
        view.phase === "running" &&
        view.study?.round === command.round &&
        !view.report &&
        !view.result
      );
    case "robot":
      return (
        view.variant === "robot" &&
        view.role === "student" &&
        view.participant.version === command.version &&
        (view.phase === "running" ||
          (view.phase === "finished" &&
            view.participant.completed === view.participant.totalRounds))
      );
    case "pause":
    case "resume":
    case "cancelStart":
    case "start":
      return (view.controls?.revision ?? 0) === command.expectedControl;
    case "finish":
      return view.phase !== "finished";
  }
}

export function useRoomSync(url: string) {
  const [view, setView] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useSubmissionReceipt();
  const submit = useRef<(command: Command) => Promise<void>>(async () => {});

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let slowSubmit: ReturnType<typeof setTimeout> | undefined;
    let acknowledged = false;
    let reading: AbortController | undefined;
    let writing: AbortController | undefined;
    let reference: ApplicantView | undefined;
    let sessionTag: string | undefined;
    let failures = 0;
    let pending: Command | undefined;
    let uncertain = false;
    let retried = false;
    let manual: Command | undefined;

    function cancelRead() {
      clearTimeout(timer);
      reading?.abort();
      reading = undefined;
    }

    function stop() {
      stopped = true;
      clearTimeout(slowSubmit);
      cancelRead();
      writing?.abort();
      pending = undefined;
    }

    function disconnect(e?: ApiError) {
      stop();
      setBusy(false);
      setView(null);
      setError(e ? errorMessage(e) : "");
      setNotice(e ? null : "expired");
    }

    function keepPayoffs(next: View) {
      if (!("applicant" in next) || next.phase === "waiting") return;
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

    async function read() {
      if (stopped) return;
      cancelRead();
      const request = new AbortController();
      reading = request;
      const target = reference
        ? url +
          "&knownPayoffTable=" +
          reference.market +
          "-" +
          reference.applicant
        : url;
      let next: Snapshot;
      try {
        next = await timedRequest<Snapshot>(target, undefined, request.signal);
      } catch (e) {
        if (request.signal.aborted) return;
        if (e instanceof ApiError && !temporary(e) && e.status !== 429)
          return disconnect(e);
        setNotice(pending ? "checking" : "connecting");
        timer = setTimeout(read, retryDelay(failures++));
        return;
      }
      if (request.signal.aborted) return;
      failures = 0;
      if (sessionTag && next.sessionTag !== sessionTag) return disconnect();
      sessionTag = next.sessionTag;
      keepPayoffs(next);
      setView(next);

      // A foreground refresh can finish before the original write. Never
      // infer a missing answer from that read; send() will check again.
      if (writing) return;
      if (pending) {
        clearTimeout(slowSubmit);
        // A last submission can open the next round before the first read.
        // A clock-driven transition by itself is never proof of submission.
        if (
          pending.action === "submit" &&
          acknowledged &&
          pending.round &&
          (next.phase === "finished" ||
            (next.variant !== "robot" && next.study?.round !== pending.round))
        )
          setReceipt({ round: pending.round });
        if (
          pending.action === "submit" &&
          pending.round &&
          !stillOpen(next, pending)
        )
          setError("");
        if (uncertain && stillOpen(next, pending)) {
          if (
            !retried &&
            sessionTag &&
            (pending.action === "submit" || pending.action === "robot")
          ) {
            retried = true;
            return send(pending);
          }
          manual = pending;
        }
        pending = undefined;
        setBusy(false);
      }
      if (manual && !stillOpen(next, manual)) manual = undefined;
      setNotice(manual ? "retry" : null);
      if (next.phase !== "finished") {
        const deadline =
          next.controls?.pausedAt !== undefined
            ? undefined
            : (next.controls?.startsAt ??
              (next.variant !== "robot" && next.study?.deadlineAt));
        const remaining =
          deadline && "serverNow" in next && next.serverNow !== undefined
            ? deadline - next.serverNow
            : undefined;
        // Wake at the deadline even for very short rounds. Spread refreshes
        // across a small interval so a class doesn't poll in lockstep.
        timer = setTimeout(
          read,
          remaining === undefined
            ? pollMs
            : Math.min(
                pollMs,
                Math.max(0, remaining) + 50 + Math.random() * 250,
              ),
        );
      }
    }

    async function send(command: Command): Promise<void> {
      cancelRead();
      const request = new AbortController();
      writing = request;
      uncertain = false;
      try {
        await timedRequest(url, { ...command, sessionTag }, request.signal);
        acknowledged = true;
      } catch (e) {
        if (request.signal.aborted) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403))
          return disconnect(e);
        if (temporary(e)) {
          uncertain = true;
          setNotice("checking");
        } else {
          setError(errorMessage(e));
        }
      }
      if (request.signal.aborted) return;
      writing = undefined;
      // Even an acknowledged POST needs a fresh snapshot. A failed GET
      // retries only the read and keeps the controls locked until confirmed.
      await read();
    }

    submit.current = async (command) => {
      if (stopped || pending) return;
      pending = command;
      manual = undefined;
      retried = false;
      acknowledged = false;
      setError("");
      setReceipt(undefined);
      setNotice(null);
      setBusy(true);
      if (command.action === "submit")
        slowSubmit = setTimeout(() => {
          setNotice((current) => current ?? "processing");
        }, 2000);
      await send(command);
    };

    const unsubscribe = onRoomResume(read);
    void read();
    return () => {
      stop();
      unsubscribe();
    };
  }, [url, setReceipt]);

  return {
    view,
    busy,
    notice,
    submittedRound: receipt?.round,
    error,
    post: (command: Command) => submit.current(command),
  };
}
