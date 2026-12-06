import type { Design } from "./design";

export const INFORMATION_LEVELS = ["zero", "low", "partial", "full"] as const;
export type InformationLevel = (typeof INFORMATION_LEVELS)[number];
export const DEFAULT_INFORMATION: InformationLevel = "partial";

export function fullInformation(design: Design, level: InformationLevel) {
  if (level === "full")
    return {
      payoffs: design.payoffs,
      practicePriority: design.practicePriority,
    };
}

export function formatApplicantNumbers(ids: readonly number[]) {
  const ranges: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    const start = ids[i];
    while (i + 1 < ids.length && ids[i + 1] === ids[i] + 1) i++;
    ranges.push(start === ids[i] ? String(start) : start + "–" + ids[i]);
  }
  return ranges.join(", ");
}

export function applicantCompanies(
  design: Design,
  applicant: number,
  level: InformationLevel,
): ApplicantCompany[] {
  return design.companies.map((company, i) => {
    const preferred = company.priorityGroup;
    const row = {
      id: company.id,
      capacity: company.capacity,
      points: design.payoffs[applicant - 1][i],
    };
    if (level === "zero") return row;
    if (level === "low")
      return { ...row, preferred: preferred.includes(applicant) };
    return { ...row, priorityIds: preferred };
  });
}

export type ApplicantCompany = {
  id: string;
  capacity: number;
  points: number;
  preferred?: boolean;
  priorityIds?: number[];
};
