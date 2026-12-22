import { MARKET_TYPES, type KpMarket, type RegularityMarket } from "./market";
import { seededRandom } from "@/lib/seeded-random";
import type { CandidateCard, MarketType, ReportFormat } from "./market";

export type BankMarket = {
  id: string;
  n: number;
  m?: number;
  k: number;
  seed: number;
  seat: number;
  candidates: CandidateCard[];
  displayOrderL: string[];
  cfPayoffs: number[];
  cfMatchedIds: (string | null)[];
  histogram?: number[];
  /** In a short-list cutoff market, applicants whose preference list contains the participant's seat. */
  candidateCount?: number;
};

export type BankEntry = {
  bankId: number;
  small1xA: string[];
  small1xB: string[];
  small1xLS: string[];
  small3xA: string[];
  small3xB: string[];
  large1xA: string[];
  large1xB: string[];
};

export type ScheduleMode = "full" | "short" | "classroom20" | "quick";

export function isResearchSchedule(schedule: ScheduleMode) {
  return schedule === "full" || schedule === "short";
}
export type FormatOrder = "T_first" | "L_first";
export type FormatOrderSetting = "balanced" | FormatOrder;

export type RoundPlanEntry = {
  /** 1-based global round index across Period 1 & Period 2 */
  round: number;
  period: 1 | 2;
  /** 1-based block index within this period */
  blockIndex: number;
  /** 1-based round index inside the current block */
  roundInBlock: number;
  /** Total rounds inside the current block */
  blockSize: number;
  format: ReportFormat;
  marketType: MarketType;
  multiplier: 1 | 3;
  marketId: string;
};

export type Extension = boolean | "regularity+akl";
type ExtensionMarket = RegularityMarket | "A200";
function permutations(items: ExtensionMarket[]): ExtensionMarket[][] {
  if (!items.length) return [[]];
  return items.flatMap((type) =>
    permutations(items.filter((item) => item !== type)).map((rest) => [
      type,
      ...rest,
    ]),
  );
}
const regularityOrders = permutations(["C20", "C50", "C200"]);
const combinedOrders = permutations(["C20", "C50", "C200", "A200"]);
export const CORE_ROUNDS = 36;
export const extraRounds = (mode?: Extension) =>
  mode === "regularity+akl" ? 16 : mode ? 12 : 0;
export function arrivalOrder(index?: number) {
  if (index === undefined || !Number.isSafeInteger(index) || index < 0)
    throw Error("KP extension requires an arrival index");
  return index % combinedOrders.length;
}
export const extensionOrder = (sequenceId: number) =>
  (sequenceId - 1) % regularityOrders.length;

export type BankDataset = {
  akl?: { banks: { A200: string[] }[]; markets: Record<string, BankMarket> };
  regularity?: {
    banks: Record<RegularityMarket, string[]>[];
    markets: Record<string, BankMarket>;
  };
  version: number;
  practice: {
    p1: BankMarket;
    p2: BankMarket;
  };
  banks: BankEntry[];
  markets: Record<string, BankMarket>;
  threshold?: {
    banks: Record<KpMarket, string[]>[];
    markets: Record<string, BankMarket>;
    practice: BankMarket[];
    practiceV2?: BankMarket[];
  };
  pilot?: {
    banks: { short2000: string[]; complete2000: string[] }[];
    markets: Record<string, BankMarket>;
  };
};

export const BANK_COUNT = 10;
export const SEQUENCE_COUNT = 18;

/** All 6 permutations of the 3 market types for Period 1 (Period 2 uses exact reverse). */
export const MARKET_PERMUTATIONS: readonly (readonly [
  MarketType,
  MarketType,
  MarketType,
])[] = [
  ["small_1x", "large_1x", "small_3x"],
  ["small_1x", "small_3x", "large_1x"],
  ["large_1x", "small_1x", "small_3x"],
  ["large_1x", "small_3x", "small_1x"],
  ["small_3x", "small_1x", "large_1x"],
  ["small_3x", "large_1x", "small_1x"],
] as const;

export type SequenceSpec = {
  sequenceId: number;
  formatOrder: FormatOrder;
  period1Format: "T" | "L" | "cutoff";
  period2Format: "T" | "L";
  period1Markets: readonly MarketType[];
  period2Markets: readonly MarketType[];
};

// Williams design: every ordered pair of different markets occurs once
// in adjacent positions across the four sequences.
const FULL_MARKET_ORDERS: MarketType[][] = [
  ["small_1x", "large_1x", "complete2000", "short2000"],
  ["large_1x", "short2000", "small_1x", "complete2000"],
  ["short2000", "complete2000", "large_1x", "small_1x"],
  ["complete2000", "small_1x", "short2000", "large_1x"],
];

export function getSequenceSpec(
  sequenceId: number,
  thresholdDesign = false,
  kp = thresholdDesign,
): SequenceSpec {
  if (kp) {
    // Williams square and its nine reversals balance both position and carryover.
    const index =
      (((Math.floor(sequenceId) - 1) % SEQUENCE_COUNT) + SEQUENCE_COUNT) %
      SEQUENCE_COUNT;
    const order = [0, 1, 8, 2, 7, 3, 6, 4, 5].map(
      (i) => MARKET_TYPES[(i + index) % 9].id,
    );
    return {
      sequenceId: index + 1,
      formatOrder: "T_first",
      period1Format: "cutoff",
      period2Format: "L",
      period1Markets: index >= 9 ? order.reverse() : order,
      period2Markets: [],
    };
  }
  if (thresholdDesign) {
    const index = (((sequenceId - 1) % 8) + 8) % 8;
    const line = FULL_MARKET_ORDERS[index % 4];
    const list = line
      .filter((m) => m === "small_1x" || m === "large_1x")
      .reverse();
    const lineFirst = index < 4;
    return {
      sequenceId: index + 1,
      formatOrder: lineFirst ? "T_first" : "L_first",
      period1Format: lineFirst ? "T" : "L",
      period2Format: lineFirst ? "L" : "T",
      period1Markets: lineFirst ? line : list,
      period2Markets: lineFirst ? list : line,
    };
  }
  const clamped = (((Math.floor(sequenceId) - 1) % 12) + 12) % 12; // 0..11
  const formatOrder: FormatOrder = clamped < 6 ? "T_first" : "L_first";
  const perm = MARKET_PERMUTATIONS[clamped % 6];
  const rev: [MarketType, MarketType, MarketType] = [perm[2], perm[1], perm[0]];
  return {
    sequenceId: clamped + 1,
    formatOrder,
    period1Format: formatOrder === "T_first" ? "T" : "L",
    period2Format: formatOrder === "T_first" ? "L" : "T",
    period1Markets: perm,
    period2Markets: rev,
  };
}

/**
 * Interleaved arrival order across the 12 sequences so even small sessions
 * (e.g. 2, 4, 6, 10 pilot participants) maintain an exact 50/50 split between
 * T_first (sequences 1..6) and L_first (sequences 7..12).
 */
const INTERLEAVED_SEQUENCES = [1, 7, 2, 8, 3, 9, 4, 10, 5, 11, 6, 12] as const;

export function assignParticipantPlan(
  arrivalIndex: number,
  formatOrderMode: FormatOrderSetting = "balanced",
  thresholdDesign = false,
  kp = thresholdDesign,
): {
  sequenceId: number;
  bankId: number;
  swapHalves: boolean;
  formatOrder: FormatOrder;
} {
  const idx = Math.max(0, Math.floor(arrivalIndex));
  if (kp)
    return {
      sequenceId: (idx % SEQUENCE_COUNT) + 1,
      bankId: (idx % BANK_COUNT) + 1,
      swapHalves: false,
      formatOrder: "T_first",
    };
  if (thresholdDesign) {
    const balanced = formatOrderMode === "balanced";
    const pos = idx % (balanced ? 8 : 4);
    const cycle = Math.floor(idx / (balanced ? 8 : 4));
    const order = balanced ? Math.floor(pos / 2) : pos;
    const lineFirst = balanced ? pos % 2 === 0 : formatOrderMode === "T_first";
    return {
      sequenceId: order + (lineFirst ? 1 : 5),
      bankId: ((pos + cycle * 3) % BANK_COUNT) + 1,
      // Flip the two card sets when a sequence revisits a bank.
      swapHalves: (order + cycle + Math.floor(cycle / BANK_COUNT)) % 2 === 1,
      formatOrder: lineFirst ? "T_first" : "L_first",
    };
  }
  if (formatOrderMode === "balanced") {
    const pos = idx % 12;
    const cycle = Math.floor(idx / 12);
    const sequenceId = INTERLEAVED_SEQUENCES[pos];
    const bankId = ((pos + cycle * 3) % BANK_COUNT) + 1;
    const swapHalves = (Math.floor(pos / 2) + cycle) % 2 === 1;
    return {
      sequenceId,
      bankId,
      swapHalves,
      formatOrder: sequenceId <= 6 ? "T_first" : "L_first",
    };
  }
  const pos = idx % 6;
  const cycle = Math.floor(idx / 6);
  const sequenceId = formatOrderMode === "T_first" ? pos + 1 : pos + 7;
  const bankId = ((pos + cycle * 3) % BANK_COUNT) + 1;
  // A sequence revisits the same bank every ten cycles. Flip halves on
  // that visit as well, so forcing the first format still crosses both halves.
  const swapHalves = (pos + Math.floor(cycle / 2)) % 2 === 1;
  return {
    sequenceId,
    bankId,
    swapHalves,
    formatOrder: formatOrderMode,
  };
}

function getBank(dataset: BankDataset, bankId: number): BankEntry {
  const idx =
    (((Math.floor(bankId) - 1) % BANK_COUNT) + BANK_COUNT) % BANK_COUNT;
  return dataset.banks[idx];
}

export function getBankMarket(
  dataset: BankDataset,
  marketId: string,
): BankMarket {
  if (marketId === "P1") return dataset.practice.p1;
  if (marketId === "P2") return dataset.practice.p2;
  const found =
    dataset.markets[marketId] ??
    dataset.threshold?.markets[marketId] ??
    dataset.akl?.markets[marketId] ??
    dataset.regularity?.markets[marketId] ??
    dataset.pilot?.markets[marketId];
  if (!found) throw new Error(`Unknown market id: ${marketId}`);
  return found;
}

export function getPracticeMarket(
  dataset: BankDataset,
  period: 1 | 2,
): BankMarket {
  return period === 1 ? dataset.practice.p1 : dataset.practice.p2;
}

export function getAllBankMarkets(dataset: BankDataset): BankMarket[] {
  return Object.values(dataset.markets);
}

export function getScheduleCounts(
  schedule: ScheduleMode,
  thresholdDesign = isResearchSchedule(schedule),
  kp = thresholdDesign,
): {
  perBlock: number;
  lsCount: number;
  tPeriodRounds: number;
  lPeriodRounds: number;
  totalRounds: number;
} {
  if (kp) {
    const perBlock = schedule === "short" ? 3 : 4;
    const totalRounds = MARKET_TYPES.length * perBlock;
    return {
      perBlock,
      totalRounds,
      tPeriodRounds: totalRounds,
      lPeriodRounds: 0,
      lsCount: 0,
    };
  }
  if (schedule === "quick") {
    return {
      perBlock: 1,
      lsCount: 1,
      tPeriodRounds: 3,
      lPeriodRounds: 4,
      totalRounds: 7,
    };
  }
  if (
    schedule === "classroom20" ||
    (schedule === "short" && !thresholdDesign)
  ) {
    return {
      perBlock: 3,
      lsCount: 2,
      tPeriodRounds: 9,
      lPeriodRounds: 11,
      totalRounds: 20,
    };
  }
  const perBlock = schedule === "short" ? 3 : 4;
  return {
    perBlock,
    lsCount: perBlock,
    tPeriodRounds: perBlock * (thresholdDesign ? 4 : 3),
    lPeriodRounds: perBlock * (thresholdDesign ? 3 : 4),
    totalRounds: perBlock * 7,
  };
}

// Each bank gets nine distinct Williams sequences before seat 91 repeats seat 1.
// Cache only rotations, never question IDs or participant data.
const kpRotations = new Map<string, Map<number, number[]>>();

function balancedRotations(bankId: number, size: number) {
  const key = bankId + ":" + size;
  const cached = kpRotations.get(key);
  if (cached) return cached;

  const sequences = Array.from({ length: 9 }, (_, i) =>
    getSequenceSpec(bankId + i * BANK_COUNT, true),
  );
  const result = new Map<number, number[]>();
  for (const spec of sequences) result.set(spec.sequenceId, []);
  for (const [market, { id }] of MARKET_TYPES.entries()) {
    const blocks = sequences.map((s) => s.period1Markets.indexOf(id));
    const shifts: number[] = [];
    const start = (bankId - 1 + market) % size;
    function assign(i: number): boolean {
      if (i === sequences.length) return true;
      // For four rounds reserve the ninth seat's extra rotation up front.
      const choices = size === 4 && i === 8 ? 1 : size;
      for (let j = 0; j < choices; j++) {
        const shift = (start + i + j) % size;
        // Every group of 'size' seats uses each rotation once. Seats seeing
        // this market in the same block must also use distinct rotations.
        if (shifts.slice(i - (i % size)).includes(shift)) continue;
        if (shifts.some((s, k) => s === shift && blocks[k] === blocks[i]))
          continue;
        shifts.push(shift);
        if (assign(i + 1)) return true;
        shifts.pop();
      }
      return false;
    }
    if (!assign(0))
      throw Error("No balanced KP rotation for " + key + "/" + id);
    sequences.forEach((s, i) => {
      result.get(s.sequenceId)![blocks[i]] = shifts[i];
    });
  }
  kpRotations.set(key, result);
  return result;
}

/**
 * Build the complete ordered list of rounds for a participant given their
 * sequence, bank, and schedule. Only older card designs use swapHalves.
 */
export function buildRoundPlan(
  dataset: BankDataset,
  opts: {
    sequenceId: number;
    bankId: number;
    swapHalves: boolean;
    schedule: ScheduleMode;
    thresholdDesign?: boolean;
    kp?: boolean;
    balancedQuestionOrder?: boolean;
    regularityExtension?: Extension;
    extensionOrder?: number;
  },
): RoundPlanEntry[] {
  const thresholdDesign =
    opts.thresholdDesign ?? isResearchSchedule(opts.schedule);
  const kp = opts.kp ?? thresholdDesign;
  const spec = getSequenceSpec(opts.sequenceId, thresholdDesign, kp);

  const { perBlock, lsCount } = getScheduleCounts(
    opts.schedule,
    thresholdDesign,
    kp,
  );

  // The generator balances the prefixes used in quick and short runs. Rotate
  // within each chosen prefix to vary presentation order across sequences.
  function scheduledMarkets(
    ids: readonly string[],
    count: number,
    rotation?: number,
  ): string[] {
    const block = ids.slice(0, count);
    const offset =
      rotation ?? (spec.sequenceId + opts.bankId - 2) % block.length;
    return [...block.slice(offset), ...block.slice(0, offset)];
  }

  if (kp) {
    const group = dataset.threshold?.banks[opts.bankId - 1];
    if (!group) throw Error("Missing KP bank");
    // Manual sequence/bank pairs outside the arrival cycle keep the old order.
    const rotations =
      opts.balancedQuestionOrder === false
        ? undefined
        : balancedRotations(opts.bankId, perBlock).get(spec.sequenceId);
    const core = spec.period1Markets.flatMap((type, i) =>
      scheduledMarkets(group[type as KpMarket], perBlock, rotations?.[i]).map(
        (marketId, j): RoundPlanEntry => ({
          round: i * perBlock + j + 1,
          period: 1,
          blockIndex: i + 1,
          roundInBlock: j + 1,
          blockSize: perBlock,
          format: "cutoff",
          marketType: type,
          multiplier: 1,
          marketId,
        }),
      ),
    );
    if (!opts.regularityExtension) return core;
    const extra = dataset.regularity?.banks[opts.bankId - 1];
    if (!extra || core.length !== CORE_ROUNDS)
      throw Error("Invalid KP extension bank");
    // sequenceId-1 is arrival index mod 18, so it preserves mod 6.
    const order =
      opts.regularityExtension === "regularity+akl"
        ? combinedOrders[opts.extensionOrder ?? -1]
        : regularityOrders[extensionOrder(spec.sequenceId)];
    if (!order) throw Error("Missing extension order");
    const extension = order.flatMap((type, i) => {
      // Use the rotation of the corresponding same-size registered market.
      const sibling = spec.period1Markets.findIndex(
        (m) => m === "S" + type.slice(1),
      );
      const ids =
        type === "A200"
          ? dataset.akl?.banks[opts.bankId - 1]?.A200
          : extra[type];
      if (ids?.length !== 4) throw Error("Missing extension questions");
      return scheduledMarkets(ids, perBlock, rotations?.[sibling]).map(
        (marketId, j): RoundPlanEntry => ({
          round: CORE_ROUNDS + i * perBlock + j + 1,
          period: 1,
          blockIndex: i + 1,
          roundInBlock: j + 1,
          blockSize: perBlock,
          format: "cutoff",
          marketType: type,
          multiplier: 1,
          marketId,
        }),
      );
    });
    return core.concat(extension);
  }
  const bank = getBank(dataset, opts.bankId);
  const small1xT = opts.swapHalves ? bank.small1xB : bank.small1xA;
  const small1xL = opts.swapHalves ? bank.small1xA : bank.small1xB;
  const small3xT = opts.swapHalves ? bank.small3xB : bank.small3xA;
  const small3xL = opts.swapHalves ? bank.small3xA : bank.small3xB;
  const large1xT = opts.swapHalves ? bank.large1xB : bank.large1xA;
  const large1xL = opts.swapHalves ? bank.large1xA : bank.large1xB;

  const mixRng = seededRandom(
    ((opts.bankId * 9973) ^
      (opts.sequenceId * 1009) ^
      (opts.swapHalves ? 0x55aa : 0xaa55)) >>>
      0,
  );

  const plan: RoundPlanEntry[] = [];
  let globalRound = 0;

  const appendPeriod = (
    period: 1 | 2,
    periodFormat: "T" | "L",
    marketOrder: readonly MarketType[],
  ) => {
    marketOrder.forEach((marketType, bIdx) => {
      const blockIndex = bIdx + 1;
      const multiplier: 1 | 3 = marketType === "small_3x" ? 3 : 1;

      let items: Array<{ format: ReportFormat; marketId: string }>;
      if (marketType === "short2000" || marketType === "complete2000") {
        const ids = dataset.pilot?.banks[bank.bankId - 1][marketType];
        if (!ids) throw new Error("Threshold market bank unavailable");
        items = scheduledMarkets(ids, perBlock).map((marketId) => ({
          marketId,
          format: "cutoff",
        }));
      } else if (periodFormat === "T") {
        const ids =
          marketType === "small_1x"
            ? small1xT
            : marketType === "small_3x"
              ? small3xT
              : large1xT;
        items = scheduledMarkets(ids, perBlock).map((marketId) => ({
          format: "T" as const,
          marketId,
        }));
      } else if (marketType === "small_1x") {
        // Proposal §5.4: mix L and LS randomly within the same small_1x block
        const lItems = scheduledMarkets(small1xL, perBlock).map((marketId) => ({
          format: "L" as const,
          marketId,
        }));
        const lsItems = scheduledMarkets(bank.small1xLS, lsCount).map(
          (marketId) => ({
            format: "LS" as const,
            marketId,
          }),
        );
        items = [...lItems, ...lsItems];
        for (let i = items.length - 1; i > 0; i--) {
          const j = Math.floor(mixRng() * (i + 1));
          [items[i], items[j]] = [items[j], items[i]];
        }
      } else {
        const ids = marketType === "small_3x" ? small3xL : large1xL;
        items = scheduledMarkets(ids, perBlock).map((marketId) => ({
          format: "L" as const,
          marketId,
        }));
      }

      items.forEach((item, rIdx) => {
        globalRound += 1;
        plan.push({
          round: globalRound,
          period,
          blockIndex,
          roundInBlock: rIdx + 1,
          blockSize: items.length,
          format: item.format,
          marketType,
          multiplier,
          marketId: item.marketId,
        });
      });
    });
  };

  if (spec.period1Format === "cutoff")
    throw Error("Expected a classroom sequence");
  appendPeriod(1, spec.period1Format, spec.period1Markets);
  appendPeriod(2, spec.period2Format, spec.period2Markets);
  return plan;
}

/**
 * Return candidates in the exact visual display order for the given reporting format:
 * - T and LS: descending valuation order (true preference order)
 * - L: deterministic shuffled order (`market.displayOrderL`)
 */
export function getDisplayCandidates(
  market: BankMarket,
  format: ReportFormat,
): CandidateCard[] {
  if (format === "T" || format === "LS") {
    return [...market.candidates];
  }
  const byId = new Map(market.candidates.map((c) => [c.id, c]));
  return market.displayOrderL
    .map((id) => byId.get(id))
    .filter((c): c is CandidateCard => Boolean(c));
}
