import { Zip, ZipDeflate } from "fflate";
import { EXPORTS } from "@/experiments/double-auction/lib/exports";
import { api, ApiError } from "./client";
import type { SeriesStep } from "./experiment-series";
import { EXPERIMENT_CATALOG } from "./experiment-catalog";
import { roomApiHref } from "./room-session";

function folderName({ title, experiment }: SeriesStep, index: number) {
  // Keep a teacher's title in a single path component on Windows and macOS.
  const name = title
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\p{Cc}]+/gu, "_")
    .replace(/^[. _]+|[. _]+$/g, "");
  return (
    String(index + 1).padStart(2, "0") +
    "_" +
    (name || EXPERIMENT_CATALOG[experiment].title)
  );
}

function csvFiles({ code, experiment }: SeriesStep) {
  const file = (name: string, route: string, params = "") => ({
    name: name + ".csv",
    url: roomApiHref(code, "teacher", route) + params,
  });
  const files = [file("attendance", "/students", "&kind=attendance")];
  switch (experiment) {
    case "institutions":
    case "pgg":
      files.push(file("results", "/students", "&kind=results"));
      if (experiment === "institutions")
        for (const { kind } of EXPORTS)
          if (kind !== "settings")
            files.push(
              file(kind, "/export", "&kind=" + kind + "&includeEmpty=1"),
            );
      break;
    case "matching":
      files.push(file("matching", "/matching/export"));
      break;
    case "judgment":
      files.push(file("judgment", "/judgment/export", "&format=csv"));
      break;
    case "evolution":
      files.push(file("responses", "/evolution/export", "&format=csv"));
      break;
    case "emh":
      for (const kind of [
        "participants",
        "trades",
        "results",
        "payouts",
        "audit",
      ])
        files.push(file(kind, "/emh/export", "&kind=" + kind));
      break;
  }
  return files;
}

// Each room has a separate path-scoped teacher cookie. Let the browser request
// the native exports one at a time and retain only the compressed chunks.
export async function seriesCsvZip(
  code: string,
  signal: AbortSignal,
  onStep: (step: number) => void,
) {
  const { steps } = await api<{ steps: SeriesStep[] }>(
    roomApiHref(code, "teacher", "/series") + "&export=csv",
    undefined,
    signal,
  );
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk.slice());
  });
  for (const [index, step] of steps.entries()) {
    onStep(index + 1);
    const folder = folderName(step, index);
    for (const { name, url } of csvFiles(step)) {
      const response = await fetch(url, { cache: "no-store", signal });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        // Before EMH assigns markets, the attendance list is its only CSV.
        if (
          step.experiment === "emh" &&
          name === "participants.csv" &&
          response.status === 409 &&
          detail?.code === "EMH_MARKETS_UNASSIGNED"
        )
          break;
        throw new ApiError(name, response.status, detail?.code);
      }
      if (
        !response.body ||
        !/^text\/csv\b/i.test(response.headers.get("Content-Type") ?? "")
      )
        throw new Error(name);
      const entry = new ZipDeflate(folder + "/" + name, { level: 1 });
      zip.add(entry);
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        entry.push(value);
      }
      if (!entry.size) throw new Error(name);
      entry.push(new Uint8Array(), true);
    }
  }
  zip.end();
  return new Blob(chunks, { type: "application/zip" });
}
