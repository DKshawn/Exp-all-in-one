import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import type { CompanyTerms } from "../design";
import styles from "./room.module.css";

export function CompanyHiringLimits({
  companies,
}: {
  companies: readonly CompanyTerms[];
}) {
  const t = translator(useExperimentLanguage());
  const title = t(
    "1グループあたりの企業別定員",
    "每组各公司招聘名额",
    "Company capacities per group",
  );
  return (
    <div
      className={styles.hiringLimits}
      tabIndex={0}
      role="region"
      aria-label={title}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{t("企業", "公司", "Company")}</th>
            {companies.map(({ id }) => (
              <th key={id} scope="col">
                {id}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t("定員（人）", "名额（人）", "Capacity")}</th>
            {companies.map(({ id, capacity }) => (
              <td key={id}>{capacity}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
