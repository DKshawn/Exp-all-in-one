import type { Swap } from "./paired";
import type { StudyRandom } from "./random";
import { check, type ExchangeDisplay, type Row, type Seat } from "./rules";

export type Visibility = "visible" | "hidden";
export type Exchange = Swap & {
  unit: number;
  unitSize: 2 | 3;
  position: number;
  source: number;
  displays: Record<
    number,
    ExchangeDisplay & { previousLetters: Record<number, string> }
  >;
};

export function lettersFor(viewer: Seat, group: Seat[], rng: StudyRandom) {
  return Object.fromEntries(
    rng
      .shuffle(group.filter((p) => p !== viewer))
      .map((peer, i) => [peer.id, "ABCDE"[i]]),
  ) as Record<number, string>;
}

// The order of a unit is the direction of travel. A pair is a cycle of length two.
export function drawExchanges(
  candidates: Pick<Swap, "L" | "M" | "core">[],
  round: number,
  previous: Map<number, number | null>,
  rng: StudyRandom,
): Exchange[] {
  const n = candidates.length;
  const pairs = (n - (n % 2 ? 3 : 0)) / 2;
  const same =
    pairs % 4 === 2 && round === 17
      ? Math.floor(pairs / 4)
      : Math.round(pairs / 4);
  const order = candidates.map((_, i) => i);
  let units: number[][];
  do {
    rng.shuffle(order);
    units = Array.from({ length: pairs }, (_, i) =>
      order.slice(2 * i, 2 * i + 2),
    );
    if (n % 2) units.push(order.slice(-3));
  } while (
    units.some((unit) =>
      unit.some((g, i) => previous.get(g) === unit[(i + 1) % unit.length]),
    )
  );
  const types = rng.shuffle(
    Array.from({ length: pairs }, (_, i) =>
      i < same ? "LL" : i < 2 * same ? "MM" : "LM",
    ),
  );
  return units.flatMap((unit, index) => {
    const unitSize = unit.length === 3 ? 3 : 2;
    const kinds =
      unitSize === 3
        ? rng.shuffle([...(round === 9 ? "LLM" : "LMM")])
        : types[index];
    return unit.map((group, i): Exchange => {
      const from = (i + unitSize - 1) % unitSize;
      const source = unit[from];
      const out = kinds[i] as "L" | "M";
      const incoming = kinds[from] as "L" | "M";
      return {
        round,
        group,
        unit: index + 1,
        unitSize,
        position: i + 1,
        partner: unit[(i + 1) % unitSize],
        source,
        out,
        incoming,
        ...candidates[group],
        sent: candidates[group][out],
        received: candidates[source][incoming],
        displays: {},
      };
    });
  });
}

// The research IDs stay in the export. The student only receives this viewer's
// ordered table, built from the destination's previous round, never the mover's score.
export function recordDisplays(
  events: Exchange[],
  before: Seat[][],
  after: Seat[][],
  previous: Row[],
  visibility: Visibility,
  rng: StudyRandom,
) {
  const amounts = new Map(previous.map((row) => [row.id, row.amount]));
  const visible = visibility === "visible";
  for (const event of events) {
    const { group, sent, received, round } = event;
    const newcomer = round === 9 ? "E" : "F";
    for (const viewer of after[group]) {
      const moved = viewer.id === received;
      const old = moved
        ? lettersFor(viewer, before[group], rng)
        : viewer.letters!;
      const rows = before[group]
        .map((p): ExchangeDisplay["rows"][number] => ({
          label: p === viewer ? "あなた" : old[p.id],
          amount: amounts.get(p.id)!,
          status: visible && p.id === sent ? "out" : null,
        }))
        .sort((a, b) =>
          a.label === "あなた"
            ? -1
            : b.label === "あなた"
              ? 1
              : a.label.localeCompare(b.label),
        );
      if (visible) {
        const next = { ...old };
        delete next[sent];
        if (!moved) next[received] = newcomer;
        viewer.letters = next;
      } else {
        // No surviving letter or row position can identify the missing person.
        viewer.letters = lettersFor(viewer, after[group], rng);
      }
      check(
        Object.keys(viewer.letters).length === 4,
        "メンバーの表示を確認してください。",
      );
      // Both conditions identify the newcomer. Only the visible condition
      // links the old roster to the new one.
      rows.push({
        label: moved ? "あなた" : viewer.letters[received],
        amount: null,
        status: "in",
      });
      viewer.exchangeDisplay = { round, moved, rows };
      event.displays[viewer.id] = {
        ...viewer.exchangeDisplay,
        previousLetters: old,
      };
    }
  }
}
