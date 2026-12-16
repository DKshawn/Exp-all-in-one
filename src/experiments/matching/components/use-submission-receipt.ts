import { useEffect, useState } from "react";

// Keep the lifetime independent of the student panel. Switching demo views
// or starting another round must not replay an old confirmation.
export function useSubmissionReceipt() {
  const [receipt, setReceipt] = useState<{
    round: number;
    group?: number;
    applicant?: number;
  }>();
  useEffect(() => {
    if (!receipt) return;
    const timer = setTimeout(() => setReceipt(undefined), 2500);
    return () => clearTimeout(timer);
  }, [receipt]);
  return [receipt, setReceipt] as const;
}
