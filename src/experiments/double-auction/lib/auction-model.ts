import type { GoodId } from "./catalog";
import type { Study } from "./study-core";
import type {
  MarketSettings,
  Phase,
  Quote,
  Role,
  RoomConfig,
  Trade,
} from "./types";

export type Participant = {
  id: string;
  joinedAt?: number;
  withdrawnAt?: number;
  alias: string;
  nickname: string;
  role: Role;
  seat: number;
  limits: Record<GoodId, number>;
  tokenHash: string;
  displayNickname?: string;
  pinHash: string;
  failedLogins: number;
  lockedUntil: number;
};
export type AuditEvent = {
  // Zero denotes room-wide operations; other scopes are independent markets.
  scope?: number;
  sequence: number;
  at: number;
  round: number;
  type: string;
  actor: string;
  detail: Record<string, unknown>;
};
export type Room = {
  storageVersion?: 2;
  participantCount?: number;
  study?: Study;
  code: string;
  config: RoomConfig;
  // Optional only for rooms saved before editable market settings were added.
  marketSettings?: MarketSettings;
  settingsRevision?: number;
  phase: Phase;
  round: number;
  version: number;
  deadline: number | null;
  remainingMs: number;
  createdAt: number;
  teacherTokenHash: string;
  teacherPasswordHash: string;
  teacherFailedLogins: number;
  teacherLockedUntil: number;
  participants: Participant[];
  seats: number[];
  quotes: Quote[];
  trades: Trade[];
  sequence: number;
  receipts: { actor: string; requestId: string }[];
};

export { AuctionError } from "@/lib/server/errors";

export function emit(
  room: Room,
  events: AuditEvent[],
  at: number,
  type: string,
  actor: string,
  detail: Record<string, unknown> = {},
  round = room.round,
) {
  const event = {
    sequence: ++room.sequence,
    at,
    round,
    type,
    actor,
    detail,
  };
  events.push(event);
  return event.sequence;
}
