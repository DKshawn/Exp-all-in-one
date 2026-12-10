import { seededRandom } from "@/lib/seeded-random";
import type { CandidateCard, MarketType, ReportFormat } from "./market";

export type BankMarket = {
  id: string;
  n: number;
  k: number;
  seed: number;
  seat: number;
  candidates: CandidateCard[];
  displayOrderL: string[];
  cfPayoffs: number[];
  cfMatchedIds: (string | null)[];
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

export type ScheduleMode = "full" | "short" | "quick";
export type FormatOrder = "T_first" | "L_first";
export type FormatOrderSetting = "balanced" | FormatOrder;

export type RoundPlanEntry = {
  /** 1-based global round index across Period 1 & Period 2 */
  round: number;
  period: 1 | 2;
  /** 1-based block index within the period (1..3) */
  blockIndex: 1 | 2 | 3;
  /** 1-based round index inside the current block */
  roundInBlock: number;
  /** Total rounds inside the current block */
  blockSize: number;
  format: ReportFormat;
  marketType: MarketType;
  multiplier: 1 | 3;
  marketId: string;
};

export type BankDataset = {
  version: number;
  practice: {
    p1: BankMarket;
    p2: BankMarket;
  };
  banks: BankEntry[];
  markets: Record<string, BankMarket>;
};

export const BANK_COUNT = 10;
export const SEQUENCE_COUNT = 12;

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
  sequenceId: number; // 1..12
  formatOrder: FormatOrder;
  period1Format: "T" | "L";
  period2Format: "T" | "L";
  period1Markets: readonly [MarketType, MarketType, MarketType];
  period2Markets: readonly [MarketType, MarketType, MarketType];
};

export function getSequenceSpec(sequenceId: number): SequenceSpec {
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
): {
  sequenceId: number;
  bankId: number;
  swapHalves: boolean;
  formatOrder: FormatOrder;
} {
  const idx = Math.max(0, Math.floor(arrivalIndex));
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
  const found = dataset.markets[marketId];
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

export function getScheduleCounts(schedule: ScheduleMode): {
  perBlock: number;
  lsCount: number;
  tPeriodRounds: number;
  lPeriodRounds: number;
  totalRounds: number;
} {
  if (schedule === "quick") {
    return {
      perBlock: 1,
      lsCount: 1,
      tPeriodRounds: 3,
      lPeriodRounds: 4,
      totalRounds: 7,
    };
  }
  if (schedule === "short") {
    // Proposal §5.1 fallback ("遅れたとき"): 3 rounds/block, 2 LS rounds -> 9 + 11 = 20 rounds
    return {
      perBlock: 3,
      lsCount: 2,
      tPeriodRounds: 9,
      lPeriodRounds: 11,
      totalRounds: 20,
    };
  }
  // Standard Proposal §5.1: 4 rounds/block, 4 LS rounds -> 12 + 16 = 28 rounds
  return {
    perBlock: 4,
    lsCount: 4,
    tPeriodRounds: 12,
    lPeriodRounds: 16,
    totalRounds: 28,
  };
}

/**
 * Build the complete ordered list of rounds for a participant given their
 * sequenceId (1..12), bankId (1..10), swapHalves, and schedule preset.
 */
export function buildRoundPlan(
  dataset: BankDataset,
  opts: {
    sequenceId: number;
    bankId: number;
    swapHalves: boolean;
    schedule: ScheduleMode;
  },
): RoundPlanEntry[] {
  const spec = getSequenceSpec(opts.sequenceId);
  const bank = getBank(dataset, opts.bankId);
  const { perBlock, lsCount } = getScheduleCounts(opts.schedule);

  // Common-random-numbers half assignment (Proposal §5.5 item 4)
  const small1xT = opts.swapHalves ? bank.small1xB : bank.small1xA;
  const small1xL = opts.swapHalves ? bank.small1xA : bank.small1xB;
  const small3xT = opts.swapHalves ? bank.small3xB : bank.small3xA;
  const small3xL = opts.swapHalves ? bank.small3xA : bank.small3xB;
  const large1xT = opts.swapHalves ? bank.large1xB : bank.large1xA;
  const large1xL = opts.swapHalves ? bank.large1xA : bank.large1xB;

  // The generator balances the prefixes used in quick and short runs. Rotate
  // within each chosen prefix to vary presentation order across sequences.
  function scheduledMarkets(ids: readonly string[], count: number): string[] {
    const block = ids.slice(0, count);
    const offset = (spec.sequenceId + bank.bankId - 2) % block.length;
    return [...block.slice(offset), ...block.slice(0, offset)];
  }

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
    marketOrder: readonly [MarketType, MarketType, MarketType],
  ) => {
    marketOrder.forEach((marketType, bIdx) => {
      const blockIndex = (bIdx + 1) as 1 | 2 | 3;
      const multiplier: 1 | 3 = marketType === "small_3x" ? 3 : 1;

      let items: Array<{ format: ReportFormat; marketId: string }>;
      if (periodFormat === "T") {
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
