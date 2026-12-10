import data from "../robot/market-bank.json";
import threshold from "../robot/threshold-bank.json";
import type { BankDataset } from "../robot/bank";

// Only the teacher-authorized demo is given the full dataset as page props.
export const robotBank: BankDataset = { ...data, threshold };
