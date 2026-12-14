export class AuctionError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = status === 401
      ? "SESSION_EXPIRED"
      : status === 403
        ? "FORBIDDEN"
        : status === 429
          ? "RATE_LIMITED"
          : "OPERATION_REJECTED",
  ) {
    super(message);
    this.name = "AuctionError";
  }
}

// Call after the existing-seat lookup and before registration, under the same room lock.
export function requireNewSeatNickname(reentryOnly?: boolean) {
  if (reentryOnly)
    throw new AuctionError(
      "ニックネームを入力してください。",
      400,
      "NICKNAME_REQUIRED",
    );
}
