import type { translator } from "./ui-language";

// The browser never supplies authoritative answers or timing information.
export class StudentStore {
  private values = new Map<string, unknown>();
  private listeners = new Set<() => void>();
  constructor(private readonly session?: string) {}
  private key(slot: string) {
    return "experiment.tab.v1." + this.session + "." + slot;
  }
  read<T>(slot: string): T | undefined {
    if (!this.values.has(slot) && this.session) {
      try {
        const item = sessionStorage.getItem(this.key(slot));
        if (item !== null) this.values.set(slot, JSON.parse(item));
      } catch {
        /* Storage may be disabled. */
      }
    }
    return this.values.get(slot) as T | undefined;
  }
  write(slot: string, value?: unknown) {
    this.values.set(slot, value);
    if (this.session) {
      try {
        const key = this.key(slot);
        if (value === undefined) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* Continue with the tab's in-memory copy. */
      }
    }
    for (const notify of this.listeners) notify();
  }
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  draft(bucket: string, task: string) {
    const saved = this.read<{ task: string; fields: Record<string, unknown> }>(
      "draft." + bucket,
    );
    return saved?.task === task ? saved.fields : undefined;
  }
  save(bucket: string, task: string, fields: Record<string, unknown>) {
    this.write("draft." + bucket, { task, fields });
  }
  discard(bucket: string, task?: string) {
    if (task === undefined || this.draft(bucket, task))
      this.write("draft." + bucket);
  }
}

export type StudentStatus = {
  position?: number;
  starting?: boolean;
  paused?: boolean;
  pauseShown?: boolean;
  interrupted?: boolean;
  assigned?: boolean;
  withdrawn?: boolean;
  forced?: boolean;
  task?: number | string;
  deadline?: number | null;
  submitted?: boolean;
  waiting?: boolean;
  preTask?: boolean;
  ended?: boolean;
};

export function studentChange(
  before: StudentStatus | undefined,
  now: StudentStatus,
) {
  if (!before) return;
  if (
    before.position !== undefined &&
    now.position !== undefined &&
    now.position !== before.position
  )
    return now.position < before.position ? "back" : "next";
  if (now.ended) return !before.ended ? "ended" : undefined;
  if (before.starting && !now.starting && now.waiting)
    return now.submitted ? "saved" : now.preTask ? "preTask" : "cancel";
  if (before.withdrawn && !now.withdrawn) return "restored";
  if (before.assigned && !now.assigned && now.waiting) return "assigned";
  if (now.interrupted && !before.interrupted) return "interrupted";
  if (now.withdrawn) return;
  if (now.paused && !before.paused && !now.pauseShown) return "pause";
  if (before.paused && !now.paused && before.task === now.task)
    return now.submitted ? "resumeSubmitted" : "resume";
  if (
    now.paused ||
    now.waiting ||
    now.starting ||
    before.starting ||
    before.waiting ||
    before.task !== now.task ||
    now.submitted
  )
    return;
  if (before.forced && !now.forced) return "undoClose";
  if (!before.forced && now.forced) return "closing";
  if (
    now.deadline !== undefined &&
    before.deadline !== undefined &&
    before.deadline !== now.deadline
  )
    return "deadline";
}

export function studentMessage(
  key: ReturnType<typeof studentChange>,
  t: ReturnType<typeof translator>,
) {
  switch (key) {
    case "interrupted":
      return t(
        "教員が今回の回答を締め切りました。",
        "教师已提前结束本轮作答。",
        "The teacher closed this round early.",
      );
    case "cancel":
      return t(
        "開始が取り消されました。そのままお待ちください。",
        "已取消开场，请继续等待。",
        "The start was cancelled. Please wait.",
      );
    case "saved":
      return t(
        "開始が取り消されました。回答は提出済みです。そのままお待ちください。",
        "已取消开场，你的回答已提交，请继续等待。",
        "The start was cancelled. Your answers were submitted. Please wait.",
      );
    case "preTask":
      return t(
        "開始が取り消されました。事前課題を続けてください。",
        "已取消开场，请继续完成事前任务。",
        "The start was cancelled. Please continue the preliminary tasks.",
      );
    case "resume":
      return t(
        "教員が実験を再開しました。",
        "教师已恢复实验。",
        "The teacher resumed the experiment.",
      );
    case "resumeSubmitted":
      return t(
        "実験が再開されました。回答は提出済みです。",
        "实验已恢复，你的回答已提交。",
        "The experiment resumed. Your answer was submitted.",
      );
    case "pause":
      return t(
        "教員が実験を一時停止しました。",
        "教师已暂停实验。",
        "The teacher paused the experiment.",
      );
    case "undoClose":
      return t(
        "早期締切が取り消されました。回答を続けてください。",
        "已撤销提前收卷，请继续作答。",
        "Early closing was cancelled. Please continue answering.",
      );
    case "closing":
      return t(
        "まもなく回答を締め切ります。",
        "即将提前收卷。",
        "Submissions will close early.",
      );
    case "deadline":
      return t(
        "締切が変更されました。残り時間をご確認ください。",
        "截止时间已调整，请查看剩余时间。",
        "The deadline changed. Please check the time remaining.",
      );
    case "assigned":
      return t(
        "割り当てが取り消されました。そのままお待ちください。",
        "已撤销分配，请继续等待。",
        "The assignment was cancelled. Please wait.",
      );
    case "restored":
      return t(
        "実験に再び参加できるようになりました。",
        "你已恢复参加实验的资格。",
        "You can participate again.",
      );
    case "back":
      return t(
        "教員が切り替えを取り消し、前の実験に戻りました。",
        "教师已撤销切换，现已返回上一个实验。",
        "The teacher cancelled the switch. You are back in the previous experiment.",
      );
    case "next":
      return t(
        "次の実験に移りました。",
        "已进入下一个实验。",
        "You have moved to the next experiment.",
      );
    case "ended":
      return t(
        "教員が実験を終了しました。",
        "教师已结束实验。",
        "The teacher ended the experiment.",
      );
    default:
      return "";
  }
}
