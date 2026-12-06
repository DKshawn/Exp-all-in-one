import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { seededRandom } from "@/lib/seeded-random";

export const FORMAL_APPLICANTS = 150;
export const DEFAULT_COMPANY_COUNT = 7;
export const MAX_COMPANY_COUNT = 150;
export const COMPANY_IDS = Array.from({ length: MAX_COMPANY_COUNT }, (_, i) => {
  const letter = String.fromCharCode(65 + (i % 26));
  return i < 26
    ? letter
    : String.fromCharCode(64 + Math.floor(i / 26)) + letter;
});
export type Company = string;
const columns = new Map(COMPANY_IDS.map((id, i) => [id, i]));
export const companyIndex = (id: Company) => columns.get(id) ?? -1;
export type Ranking = readonly Company[];
export type Profile = "formal" | "practice";
export const defaultGroupSize = (profile: Profile) =>
  profile === "practice" ? 3 : FORMAL_APPLICANTS;
export const profileForSize = (
  groupSize: number,
  companyCount: number,
): Profile => (groupSize === 3 && companyCount === 3 ? "practice" : "formal");

export type CompanyTerms = {
  id: Company;
  capacity: number;
  priorityGroup: number[];
};
export type Design = {
  profile: Profile;
  companies: CompanyTerms[];
  payoffs: readonly (readonly number[])[];
  truth: Ranking[];
  practicePriority?: number[][];
};
export const PRACTICE_PRIORITY = [
  [3, 2, 1],
  [1, 2, 3],
  [2, 1, 3],
];

// Chen & Sönmez (2006), Table 2, random environment. Columns are A through G.
// https://doi.org/10.1016/j.jet.2004.10.006
const sourcePayoffs = [
  [14, 8, 10, 13, 16, 12, 3],
  [7, 15, 1, 6, 14, 3, 4],
  [4, 10, 5, 1, 12, 8, 15],
  [8, 7, 14, 9, 4, 11, 1],
  [11, 9, 14, 7, 12, 5, 4],
  [4, 11, 5, 9, 3, 16, 7],
  [14, 10, 8, 15, 11, 6, 5],
  [6, 9, 12, 5, 14, 10, 8],
  [12, 10, 13, 16, 9, 15, 3],
  [16, 5, 13, 12, 3, 1, 4],
  [5, 11, 8, 2, 16, 10, 7],
  [9, 6, 7, 4, 10, 13, 11],
  [4, 7, 13, 11, 8, 10, 1],
  [10, 1, 7, 5, 14, 13, 16],
  [16, 13, 5, 9, 8, 3, 6],
  [7, 12, 5, 8, 15, 9, 4],
  [14, 11, 3, 4, 10, 6, 8],
  [10, 1, 6, 11, 15, 2, 8],
  [8, 12, 16, 5, 14, 4, 13],
  [15, 4, 1, 2, 11, 14, 3],
  [3, 16, 8, 6, 7, 10, 2],
  [1, 8, 14, 15, 5, 3, 4],
  [11, 16, 12, 1, 3, 7, 15],
  [12, 11, 6, 3, 9, 4, 14],
  [8, 14, 7, 15, 1, 5, 12],
  [11, 16, 9, 7, 4, 12, 1],
  [7, 13, 15, 14, 3, 10, 12],
  [4, 15, 10, 11, 9, 6, 7],
  [11, 12, 7, 14, 6, 10, 9],
  [13, 8, 3, 12, 16, 2, 11],
  [6, 3, 10, 14, 11, 16, 1],
  [13, 12, 7, 11, 2, 16, 14],
  [2, 5, 7, 8, 15, 10, 6],
  [8, 10, 3, 14, 16, 1, 12],
  [10, 12, 2, 7, 3, 14, 8],
  [16, 3, 14, 13, 8, 10, 11],
];

function design(
  profile: Profile,
  capacities: number[],
  payoffs: readonly (readonly number[])[],
): Design {
  let start = 1;
  const companies = capacities.map((capacity, i) => {
    const priorityGroup = Array.from({ length: capacity }, (_, n) => start + n);
    start += capacity;
    return {
      id: COMPANY_IDS[i],
      capacity,
      priorityGroup:
        profile === "practice"
          ? PRACTICE_PRIORITY[i].slice(0, capacity)
          : priorityGroup,
    };
  });
  const truth = payoffs.map((row) =>
    companies
      .map((_, i) => i)
      .sort((i, j) => row[j] - row[i])
      .map((i) => companies[i].id),
  );
  return {
    profile,
    companies,
    truth,
    payoffs,
    practicePriority: profile === "practice" ? PRACTICE_PRIORITY : undefined,
  };
}
export const PRACTICE = design(
  "practice",
  [1, 1, 1],
  [
    [30, 20, 10],
    [30, 10, 20],
    [10, 30, 20],
  ],
);

// Cycle the original payoff rows within their priority company. Each source
// row appears four or five times, and that company's quota equals its group size.
const capacities = [12, 13, 25, 25, 25, 25, 25];
const sourceCapacities = [3, 3, 6, 6, 6, 6, 6];
let offset = 0;
const formalPayoffs = capacities.flatMap((capacity, i) => {
  const original = sourcePayoffs.slice(offset, offset + sourceCapacities[i]);
  offset += sourceCapacities[i];
  return Array.from(
    { length: capacity },
    (_, j) => original[j % original.length],
  );
});
export const FORMAL = design("formal", capacities, formalPayoffs);
const formalDesigns = new Map<string, Design>();

// Keep the seven original values for each applicant. Additional firms draw
// unused integers first, then distinct tenths on the same 1–16 point scale.
function expandedScores(row: readonly number[], applicant: number) {
  const random = seededRandom(applicant);
  const extra = Array.from({ length: 151 }, (_, i) => (10 + i) / 10)
    .filter((score) => !row.includes(score))
    .map((score) => ({ score, order: random() }))
    .sort(
      (a, b) =>
        Number(Number.isInteger(b.score)) - Number(Number.isInteger(a.score)) ||
        a.order - b.order,
    );
  return [...row, ...extra.map(({ score }) => score)];
}
export function validGroupSize(count: number) {
  return (
    Number.isInteger(count) && count >= 1 && count <= MAX_ROOM_PARTICIPANTS
  );
}

export function validCompanyCount(count: number) {
  return Number.isInteger(count) && count >= 1 && count <= MAX_COMPANY_COUNT;
}

export function validMarketSize(groupSize: number, companyCount: number) {
  return (
    validGroupSize(groupSize) &&
    validCompanyCount(companyCount) &&
    companyCount <= groupSize
  );
}

export function designFor(
  profile: Profile,
  companyCount = profile === "practice" ? 3 : DEFAULT_COMPANY_COUNT,
  groupSize = defaultGroupSize(profile),
): Design {
  if (
    !validMarketSize(groupSize, companyCount) ||
    profile !== profileForSize(groupSize, companyCount)
  )
    throw new Error("Invalid matching group dimensions");
  if (profile === "practice") return PRACTICE;
  if (groupSize === FORMAL_APPLICANTS && companyCount === DEFAULT_COMPANY_COUNT)
    return FORMAL;
  const key = groupSize + "/" + companyCount;
  const cached = formalDesigns.get(key);
  if (cached) return cached;

  // A and B have weight 1; later companies have weight 2. Round cumulative
  // quotas down while reserving at least one position for each company.
  const weights = Array.from({ length: companyCount }, (_, i) =>
    i < 2 ? 1 : 2,
  );
  const totalWeight = weights.reduce<number>((sum, w) => sum + w, 0);
  let filled = 0,
    cumulativeWeight = 0;
  const quotas = weights.map((weight, i) => {
    cumulativeWeight += weight;
    const target = Math.floor((groupSize * cumulativeWeight) / totalWeight);
    const end = Math.min(
      groupSize - (companyCount - i - 1),
      Math.max(filled + 1, target),
    );
    const quota = end - filled;
    filled = end;
    return quota;
  });
  // Preserve the published 150-seat adaptation. Other sizes sample evenly
  // across the source table, so a 36-seat group recovers all 36 rows in order.
  const scores = Array.from({ length: groupSize }, (_, i) => {
    const row =
      groupSize === FORMAL_APPLICANTS
        ? formalPayoffs[i]
        : sourcePayoffs[
            Math.floor(((i + 0.5) * sourcePayoffs.length) / groupSize)
          ];
    return (
      companyCount <= DEFAULT_COMPANY_COUNT ? row : expandedScores(row, i + 1)
    ).slice(0, companyCount);
  });
  const result = design("formal", quotas, scores);
  if (formalDesigns.size >= 12)
    formalDesigns.delete(formalDesigns.keys().next().value!);
  formalDesigns.set(key, result);
  return result;
}
// roleOrder[displayed applicant number - 1] is the underlying one-based role.
// Older groups have no stored permutation and retain their original numbers.
export function assignRoles(
  base: Design,
  roleOrder?: readonly number[] | null,
): Design {
  if (!roleOrder) return base;
  const displayByRole: number[] = [];
  if (roleOrder.length !== base.truth.length)
    throw new Error("Invalid role order");
  for (const [index, role] of roleOrder.entries()) {
    if (
      !Number.isInteger(role) ||
      role < 1 ||
      role > roleOrder.length ||
      displayByRole[role] !== undefined
    )
      throw new Error("Invalid role order");
    displayByRole[role] = index + 1;
  }
  const toDisplay = (role: number) => displayByRole[role];
  return {
    profile: base.profile,
    payoffs: roleOrder.map((role) => base.payoffs[role - 1]),
    truth: roleOrder.map((role) => base.truth[role - 1]),
    companies: base.companies.map((company) => ({
      ...company,
      priorityGroup: company.priorityGroup.map(toDisplay).sort((a, b) => a - b),
    })),
    practicePriority: base.practicePriority?.map((order) =>
      order.map(toDisplay),
    ),
  };
}

export const pointsFor = (
  design: Design,
  applicant: number,
  company: Company | null,
) =>
  company === null ? 0 : design.payoffs[applicant - 1][companyIndex(company)];
export function isRanking(
  value: unknown,
  design: { companies: readonly { id: Company }[] },
): value is Ranking {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= design.companies.length &&
    new Set(value).size === value.length &&
    Array.from(value).every((id) => {
      const col = companyIndex(id);
      return col >= 0 && col < design.companies.length;
    })
  );
}
export function prioritiesFor(
  design: Design,
  lottery: readonly number[],
): number[][] {
  if (design.practicePriority) return design.practicePriority;
  if (
    lottery.length !== design.truth.length ||
    new Set(lottery).size !== lottery.length ||
    !lottery.every(
      (id) => Number.isInteger(id) && id >= 1 && id <= lottery.length,
    )
  )
    throw new Error("Invalid common lottery");
  return design.companies.map((c) => {
    const primary = new Set(c.priorityGroup);
    return [
      ...lottery.filter((id) => primary.has(id)),
      ...lottery.filter((id) => !primary.has(id)),
    ];
  });
}

export function drawLottery(
  design: Design,
  randomInt: (max: number) => number,
): number[] {
  return design.profile === "practice"
    ? []
    : drawPermutation(design.truth.length, randomInt);
}

export function drawPermutation(
  size: number,
  randomInt: (max: number) => number,
) {
  const ids = Array.from({ length: size }, (_, i) => i + 1);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
