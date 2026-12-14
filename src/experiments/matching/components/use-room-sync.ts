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
import type { RobotEvent } from "../robot/protocol";

type Command =
  | { action: "start" | "finish"; grouping?: GroupingUpdate }
  | { action: "submit"; report: Ranking; round?: number }
  | { action: "robot"; version: number; event: RobotEvent };

type Snapshot = View & { sessionTag?: string };
type Notice = "connecting" | "checking" | "retry" | "expired" | null;

const pollMs = 2500;

// The server serializes submissions and checks Chen rounds and Kojima versions.
// A lost acknowledgement must never carry a choice into a later step.
function stillOpen(view: View, command: Command) {
  switch (command.action) {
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
          (view.phase === "finished" && !!view.participant.summary))
      );
    case "start":
      return view.phase === "waiting";
    case "finish":
      return view.phase !== "finished";
  }
}

export function useRoomSync(url: string) {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [error, setError] = useState("");
  const submit = useRef<(command: Command) => Promise<void>>(async () => {});

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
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
      if (next.phase !== "finished") timer = setTimeout(read, pollMs);
    }

    async function send(command: Command): Promise<void> {
      cancelRead();
      const request = new AbortController();
      writing = request;
      uncertain = false;
      try {
        await timedRequest(url, { ...command, sessionTag }, request.signal);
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
      setError("");
      setNotice(null);
      setBusy(true);
      await send(command);
    };

    const unsubscribe = onRoomResume(read);
    void read();
    return () => {
      stop();
      unsubscribe();
    };
  }, [url]);

  return {
    view,
    busy,
    notice,
    error,
    post: (command: Command) => submit.current(command),
  };
}
