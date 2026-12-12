export const payoff = (own: number, total: number) =>
  (200 - 10 * own + 4 * total) / 10;

const peerAmounts = [1, 3, 5, 7];
export const practiceOthers = peerAmounts.reduce(
  (sum, value) => sum + value,
  0,
);

export function practiceExample(own: number) {
  return {
    own,
    others: practiceOthers,
    score: payoff(own, own + practiceOthers),
    peerAmounts: [...peerAmounts],
  };
}
