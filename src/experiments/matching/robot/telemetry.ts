export const MAX_ACTION_LOG = 250;

export type ActionEvent = {
  t: number;
  op:
    | "cut"
    | "reject_all"
    | "accept"
    | "decline"
    | "unassign"
    | "move_up"
    | "move_down"
    | "reorder";
  cardId?: string;
  pos?: number;
};

export type DecisionTelemetry = {
  actionLog: ActionEvent[];
  moveCount: number;
  rtMs: number;
};
