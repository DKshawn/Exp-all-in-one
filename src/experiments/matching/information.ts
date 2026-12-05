import { PRACTICE_PRIORITY, type Design } from "./design";

export const INFORMATION_LEVELS = ["zero", "low", "partial", "full"] as const;
export type InformationLevel = (typeof INFORMATION_LEVELS)[number];
export const DEFAULT_INFORMATION: InformationLevel = "partial";

// In the three-seat practice the preferential tier is the first applicant
// in the company's fixed order. Formal firms have a contiguous priority tier.
export function applicantCompanies(
  design: Design,
  applicant: number,
  level: InformationLevel,
): ApplicantCompany[] {
  return design.companies.map((company, i) => {
    const preferred =
      design.profile === "practice"
        ? PRACTICE_PRIORITY[i].slice(0, company.capacity)
        : company.priorityGroup;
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
