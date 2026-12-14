export const defaultAlpha = 0.4;
export const minAlpha = 0.21;
export function validAlpha(value: unknown): value is number {
  if (typeof value !== "number" || value < minAlpha) return false;
  const hundredths = Math.round(value * 100);
  return Number.isSafeInteger(hundredths) && hundredths / 100 === value;
}

// Contributions are whole points or, for the interpolated pre-task, eighths.
// Multiply the integer hundredths of α before dividing to keep both exact.
export const payoff = (own: number, total: number, alpha = defaultAlpha) =>
  (100 * (20 - own) + Math.round(alpha * 100) * total) / 100;

const peerAmounts = [1, 3, 5, 7];
export const practiceOthers = peerAmounts.reduce(
  (sum, value) => sum + value,
  0,
);

export function practiceExample(own: number, alpha = defaultAlpha) {
  return {
    own,
    others: practiceOthers,
    score: payoff(own, own + practiceOthers, alpha),
    peerAmounts: [...peerAmounts],
  };
}
