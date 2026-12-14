import { isEntryFields, type EntryFields } from "./entry-fields";
import { ApiError } from "./client";
import { EXPERIMENT_CATALOG } from "./experiment-catalog";
import {
  onRoomResume,
  retryDelay,
  temporary,
  timedRequest,
} from "./room-connection";
import type { Experiment } from "./server/experiment-registry";

export type RoomEntry = { code: string } & (
  | {
      experiment: Experiment;
      entryFields: EntryFields;
      returning?: boolean;
      seriesCode?: string;
      judgment?: boolean;
      status?: never;
    }
  | { experiment?: never; status: "checking" | "retrying" | "invalid" }
);

// A lookup only identifies the form. Admission still requires the student's click.
export function watchRoomEntry(
  code: string,
  publish: (entry: RoomEntry) => void,
) {
  let active: AbortController | undefined;
  let failures = 0;
  let timer = setTimeout(identify, 150);
  const slow = setTimeout(() => {
    if (!failures) publish({ code, status: "checking" });
  }, 1000);
  const unsubscribe = onRoomResume(identify);
  function stop() {
    clearTimeout(timer);
    clearTimeout(slow);
    active?.abort();
    unsubscribe();
  }
  async function identify() {
    clearTimeout(timer);
    active?.abort();
    const request = new AbortController();
    active = request;
    try {
      const { experiment, entryFields, returning, seriesCode, judgment } =
        await timedRequest<{
          returning?: boolean;
          seriesCode?: string;
          judgment?: boolean;
          entryFields: EntryFields;
          experiment: Experiment;
        }>(`/api/rooms/${code}/entry`, undefined, request.signal);
      if (request.signal.aborted) return;
      if (
        !isEntryFields(entryFields) ||
        typeof experiment !== "string" ||
        !Object.hasOwn(EXPERIMENT_CATALOG, experiment)
      )
        throw new Error("Unknown room type");
      stop();
      publish({
        code,
        experiment,
        entryFields,
        ...(seriesCode &&
          /^[A-Z2-9]{6}$/.test(seriesCode) && { seriesCode, judgment }),
        ...(returning === true && { returning: true }),
      });
    } catch (e) {
      if (request.signal.aborted) return;
      if (e instanceof ApiError && !temporary(e) && e.status !== 429) {
        stop();
        publish({ code, status: "invalid" });
        return;
      }
      // Never guess the entry rules on failure. Judgment requires a seven-digit ID.
      publish({ code, status: "retrying" });
      timer = setTimeout(identify, retryDelay(failures++));
    }
  }
  return stop;
}
