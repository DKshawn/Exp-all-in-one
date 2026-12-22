import akl from "../robot/akl-bank.json";
import regularity from "../robot/regularity-bank.json";
import pilot from "../robot/pilot-bank.json";
import data from "../robot/market-bank.json";
import threshold from "../robot/threshold-bank.json";
import type { BankDataset } from "../robot/bank";
import {
  buildThresholdProfile,
  thresholdMarket,
} from "../robot/threshold-market";

// Only the teacher-authorized demo is given the full dataset as page props.
// Fixed, unpaid examples. Keep the scored bank and the saved-room practice intact.
const practiceV2 = [7100042, 7100034].map((seed, i) =>
  thresholdMarket(
    buildThresholdProfile(30, i === 0 ? 10 : 30, seed),
    "KP" + (i + 1),
    seed,
  ),
);
export const robotBank: BankDataset = {
  ...data,
  regularity,
  akl,
  threshold: { ...threshold, practiceV2 },
  pilot,
};
