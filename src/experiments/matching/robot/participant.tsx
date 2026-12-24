"use client";

import { StudentTask, useStudentDraft } from "@/components/student-recovery";
import { pauseTime } from "../control";
import { CORE_ROUNDS } from "./bank";
import {
  useEffect,
  useLayoutEffect,
  useId,
  useState,
  type DragEvent,
} from "react";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { activityIntroHeading, formatName } from "../components/labels";
import styles from "../components/room.module.css";
import { KojimaCompletion } from "./completion";
import { CounterfactualChart } from "./counterfactual-chart";
import { CutoffPanel } from "./cutoff-panel";
import { ListingLayout, type ApplicantListing } from "./listing-layout";
import {
  CANDIDATE_COUNT,
  REJECT_ALL,
  type CutoffChoice,
  type MarketType,
  type ReportFormat,
} from "./market";
import { roundResultMessage } from "./result-message";
import { DecisionTour, ResultTour } from "./screen-tour";
import {
  MAX_ACTION_LOG,
  type ActionEvent,
  type DecisionTelemetry,
} from "./telemetry";
import type { ParticipantState, RobotEvent, RobotView } from "./protocol";
import {
  getPeriod1Quiz,
  getPeriod2Quiz,
  type QuizQuestion,
  type WordingContext,
} from "./tasks";
import {
  CutoffRules,
  ActivityActions,
  FourByFourReferenceTable,
  RulesBriefingP2,
} from "./walkthrough";

type CardItem = { id: string; value: number };

function RoundFeedback({
  candidates,
  result,
  context,
}: {
  candidates: readonly CardItem[];
  result: Pick<
    NonNullable<ParticipantState["result"]>,
    | "acceptedIds"
    | "matchedId"
    | "payoff"
    | "cfPayoffs"
    | "selectedReferenceIndex"
    | "candidateCount"
  > & { cutoff?: CutoffChoice };
  context: WordingContext;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  return (
    <div className={styles.roundFeedback}>
      <div className={styles.roundOutcome} data-tour="outcome">
        <dl className={styles.roundScore}>
          <dt>{t("今回の得点", "本轮得分", "Round score")}</dt>
          <dd>
            {result.payoff}
            <small>{t("点", "分", result.payoff === 1 ? "pt" : "pts")}</small>
          </dd>
        </dl>
        <p className={styles.roundOutcomeText}>
          {roundResultMessage(candidates, result, context, language)}
        </p>
      </div>
      {result.cutoff !== undefined && result.candidateCount == null && (
        <p className={styles.stageNote}>
          {context === "job"
            ? t(
                "応募者全員があなたの会社をリストに入れています。",
                "所有应聘者都将你的公司列入了志愿表。",
                "Every applicant listed your firm.",
              )
            : t(
                "応募者全員があなたをリストに入れています。",
                "所有申请者都将你列入了清单。",
                "Every applicant listed you.",
              )}
        </p>
      )}
      {result.candidateCount != null && (
        <p className={styles.stageNote}>
          {context === "job"
            ? t(
                `このラウンドで、あなたの会社を就職希望リストに入れていた応募者は${result.candidateCount}人でした。`,
                `本轮共有 ${result.candidateCount} 名应聘者将你的公司列入求职志愿表。`,
                `This round, ${result.candidateCount} of the applicants listed your firm.`,
              )
            : t(
                `このラウンドで、あなたを申込リストに入れていた応募者は${result.candidateCount}人でした。`,
                `本轮共有 ${result.candidateCount} 名申请者将你列入申请清单。`,
                `This round, ${result.candidateCount} of the applicants listed you.`,
              )}
        </p>
      )}
      <CounterfactualChart candidates={candidates} result={result} />
    </div>
  );
}

type PanelProps = {
  candidates: readonly CardItem[];
  listing: ApplicantListing;
  busy: boolean;
  recordOp: (op: ActionEvent["op"], cardId?: string, pos?: number) => void;
  onSubmit: (acceptedIds: string[]) => void;
};

function DecisionInput({
  histogram,
  candidates,
  n,
  m,
  k,
  context,
  busy,
  format,
  openedAt,
  controls,
  serverNow,
  softPromptSec,
  onSubmit,
}: Pick<PanelProps, "candidates" | "busy"> & {
  histogram?: number[];
  n: number;
  m?: number;
  k: number;
  context: WordingContext;
  format: ReportFormat;
  openedAt: number;
  controls?: import("../control").Controls;
  serverNow?: number;
  softPromptSec?: number | null;
  onSubmit: (
    acceptedIds: string[],
    telemetry: DecisionTelemetry,
    cutoff?: CutoffChoice,
  ) => void;
}) {
  const [baseStart] = useState(() => {
    const elapsed = openedAt
      ? Math.max(0, (serverNow ?? Date.now()) - openedAt)
      : 0;
    return performance.now() - elapsed;
  });
  const startedAt = baseStart + pauseTime(openedAt, controls?.pauses);
  const [telemetry, setTelemetry] = useStudentDraft("telemetry", {
    actionLog: [] as ActionEvent[],
    moveCount: 0,
  });
  const elapsedMs = () =>
    Math.max(0, Math.round(performance.now() - startedAt));
  const recordOp: PanelProps["recordOp"] = (op, cardId, pos) => {
    const t = elapsedMs();
    setTelemetry((data) => ({
      moveCount: data.moveCount + 1,
      actionLog:
        data.actionLog.length < MAX_ACTION_LOG
          ? [...data.actionLog, { t, op, cardId, pos }]
          : data.actionLog,
    }));
  };
  const submit = (ids: string[], cutoff?: CutoffChoice) =>
    onSubmit(
      ids,
      {
        ...telemetry,
        actionLog: [...telemetry.actionLog],
        rtMs: elapsedMs(),
      },
      cutoff,
    );
  const listing = {
    n,
    m,
    k,
    context,
    displayedCards: format === "cutoff" ? undefined : candidates.length,
  };
  const props = { candidates, listing, busy, recordOp, onSubmit: submit };
  return (
    <>
      {softPromptSec != null && controls?.pausedAt === undefined && (
        <SoftPromptWatcher
          format={format}
          softPromptSec={softPromptSec}
          startedAt={startedAt}
        />
      )}
      {format === "cutoff" && histogram ? (
        <CutoffPanel
          histogram={histogram}
          listing={listing}
          busy={busy}
          onChoose={(choice) => {
            if (choice === REJECT_ALL) recordOp("reject_all");
            else recordOp("cut", undefined, choice);
          }}
          onSubmit={(c) => submit([], c)}
        />
      ) : format === "T" ? (
        <LineFormatPanel {...props} />
      ) : (
        <ListFormatPanel {...props} />
      )}
    </>
  );
}

function LineFormatPanel({
  candidates,
  listing,
  busy,
  onSubmit,
  recordOp,
}: PanelProps) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [cutIndex, setCutIndex] = useStudentDraft<number | null>(
    "cutIndex",
    null,
  );
  const L = candidates.length;

  const chooseCut = (acceptCount: number) => {
    const excludedCount = L - acceptCount;
    setCutIndex(acceptCount);
    recordOp("cut", undefined, excludedCount);
  };

  const slotLabel = (acceptCount: number) => {
    if (acceptCount === 0) {
      return t("▲ 全員を断る", "▲ 全部谢绝", "▲ Decline all");
    }
    if (acceptCount === L) {
      return t("▼ 全員を順位に入れる", "▼ 全部放入顺位", "▼ Include all");
    }
    return t("ここに線を引く", "在此划线", "Line here");
  };

  const handleConfirm = () => {
    if (cutIndex === null) return;
    const acceptedIds = candidates.slice(0, cutIndex).map((c) => c.id);
    onSubmit(acceptedIds);
  };

  const renderSlot = (pos: number) => {
    const isSelected = cutIndex === pos;
    const label = slotLabel(pos);
    const precedingCard = pos > 0 && pos < L ? candidates[pos - 1] : null;
    return (
      <button
        type="button"
        className={`${styles.cutSlot} ${isSelected ? styles.cutSlotActive : ""}`}
        aria-label={
          precedingCard
            ? t(
                `${label}、${precedingCard.id}の下`,
                `${label}，位于 ${precedingCard.id} 下方`,
                `${label}, below ${precedingCard.id}`,
              )
            : label
        }
        aria-pressed={isSelected}
        disabled={busy}
        onClick={() => chooseCut(pos)}
      >
        <span className={styles.cutLine} aria-hidden="true" />
        <span className={styles.cutPill} aria-hidden="true">
          {label}
        </span>
      </button>
    );
  };

  return (
    <div className={styles.ruleBody}>
      <ListingLayout listing={listing}>
        <div className={styles.lineDeck} data-tour="line">
          {renderSlot(0)}
          {candidates.map((card, i) => {
            const status =
              cutIndex === null ? "none" : i < cutIndex ? "accept" : "decline";
            return (
              <div key={card.id} className={styles.lineDeckItem} data-tour-row>
                <div
                  className={`${styles.lineCard} ${
                    status === "accept"
                      ? styles.cutAccepted
                      : status === "decline"
                        ? styles.cutDeclined
                        : ""
                  }`}
                >
                  <span className={styles.cardIdentity}>
                    <span className={styles.cardLetter}>{card.id}</span>
                    <span className={styles.cardScore}>
                      {t(
                        `${card.value} 点`,
                        `${card.value} 分`,
                        `${card.value} pts`,
                      )}
                    </span>
                  </span>
                  <span className={styles.cardStatus}>
                    {status === "accept"
                      ? t(`順位 ${i + 1}位`, `第 ${i + 1} 位`, `Rank ${i + 1}`)
                      : status === "decline"
                        ? t("断る", "谢绝", "Decline")
                        : t("未選択", "未选择", "Unselected")}
                  </span>
                </div>
                {renderSlot(i + 1)}
              </div>
            );
          })}
        </div>
      </ListingLayout>
      <div className="matching-actions">
        <button
          type="button"
          className="button primary"
          data-tour="confirm"
          disabled={busy || cutIndex === null}
          onClick={handleConfirm}
        >
          {t("この内容で確定する", "确认提交", "Confirm decision")}
        </button>
      </div>
    </div>
  );
}

function ListFormatPanel({
  candidates,
  listing,
  busy,
  onSubmit,
  recordOp,
}: PanelProps) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [acceptedIds, setAcceptedIds] = useStudentDraft<string[]>(
    "acceptedIds",
    [],
  );
  const [declinedIds, setDeclinedIds] = useStudentDraft<string[]>(
    "declinedIds",
    [],
  );
  const [dragOver, setDragOver] = useState<"accept" | "decline" | null>(null);

  const byId = new Map(candidates.map((c) => [c.id, c]));
  const assignedSet = new Set([...acceptedIds, ...declinedIds]);
  const pool = candidates.filter((c) => !assignedSet.has(c.id));

  const moveToAccept = (cardId: string) => {
    if (acceptedIds.includes(cardId)) return;
    setDeclinedIds((prev) => prev.filter((id) => id !== cardId));
    setAcceptedIds([...acceptedIds, cardId]);
    recordOp("accept", cardId, acceptedIds.length + 1);
  };

  const moveToDecline = (cardId: string) => {
    if (declinedIds.includes(cardId)) return;
    setAcceptedIds((prev) => prev.filter((id) => id !== cardId));
    setDeclinedIds([...declinedIds, cardId]);
    recordOp("decline", cardId);
  };

  const unassign = (cardId: string) => {
    setAcceptedIds((prev) => prev.filter((id) => id !== cardId));
    setDeclinedIds((prev) => prev.filter((id) => id !== cardId));
    recordOp("unassign", cardId);
  };

  const moveUp = (index: number) => {
    if (index <= 0) return;
    const next = [...acceptedIds];
    const cardId = next[index];
    [next[index - 1], next[index]] = [cardId, next[index - 1]];
    setAcceptedIds(next);
    recordOp("move_up", cardId, index);
  };

  const moveDown = (index: number) => {
    if (index < 0 || index >= acceptedIds.length - 1) return;
    const next = [...acceptedIds];
    const cardId = next[index];
    [next[index], next[index + 1]] = [next[index + 1], cardId];
    setAcceptedIds(next);
    recordOp("move_down", cardId, index + 2);
  };

  const onDragStart = (e: DragEvent, cardId: string) => {
    e.dataTransfer.setData("text/plain", cardId);
    e.dataTransfer.effectAllowed = "move";
  };

  const onDropColumn = (e: DragEvent, target: "accept" | "decline") => {
    e.preventDefault();
    setDragOver(null);
    const cardId = e.dataTransfer.getData("text/plain");
    if (!cardId || !byId.has(cardId)) return;
    if (target === "accept") moveToAccept(cardId);
    else moveToDecline(cardId);
  };

  const onDropOnAcceptedCard = (e: DragEvent, targetIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(null);
    const cardId = e.dataTransfer.getData("text/plain");
    if (!cardId || !byId.has(cardId)) return;
    setDeclinedIds((prev) => prev.filter((id) => id !== cardId));
    const next = acceptedIds.filter((id) => id !== cardId);
    const insertAt = Math.min(targetIndex, next.length);
    next.splice(insertAt, 0, cardId);
    setAcceptedIds(next);
    recordOp("reorder", cardId, insertAt + 1);
  };

  const allAssigned = pool.length === 0;

  return (
    <div className={styles.ruleBody}>
      <ListingLayout listing={listing}>
        <div className={styles.poolSection} data-tour="pool">
          <div className={styles.sectionHeaderRow}>
            <h3>{t("応募者の候補", "候选人", "Applicants")}</h3>
            <span className={styles.sectionCount}>
              {t(
                `残り ${pool.length} 人`,
                `剩余 ${pool.length} 人`,
                `${pool.length} left`,
              )}
            </span>
          </div>
          {pool.length === 0 ? (
            <p className={styles.stageNote}>
              {t(
                "すべての候補を振り分けました。下の内容を確認して確定してください。",
                "已分配全部候选人。请核对下方两栏并点击确认。",
                "All candidates are assigned. Review both columns below and confirm.",
              )}
            </p>
          ) : (
            <div className={styles.poolGrid}>
              {pool.map((card) => (
                <div
                  key={card.id}
                  className={styles.poolCard}
                  data-tour-row
                  draggable={!busy}
                  onDragStart={(e) => onDragStart(e, card.id)}
                >
                  <span className={styles.cardIdentity}>
                    <span className={styles.cardLetter}>{card.id}</span>
                    <span className={styles.cardScore}>
                      {t(
                        `${card.value} 点`,
                        `${card.value} 分`,
                        `${card.value} pts`,
                      )}
                    </span>
                  </span>
                  <span className={styles.poolCardActions}>
                    <button
                      type="button"
                      className={`button ${styles.btnAccept}`}
                      disabled={busy}
                      onClick={() => moveToAccept(card.id)}
                    >
                      {t("受入可", "放入顺位", "Include")}
                    </button>
                    <button
                      type="button"
                      className={`button ${styles.btnDecline}`}
                      disabled={busy}
                      onClick={() => moveToDecline(card.id)}
                    >
                      {t("断る", "谢绝", "Decline")}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.listColumns} data-tour="rank">
          <div
            className={`${styles.listColumn} ${styles.listColumnAccept} ${
              dragOver === "accept" ? styles.listColumnDrop : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver("accept");
            }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(e) => onDropColumn(e, "accept")}
          >
            <div className={styles.sectionHeaderRow}>
              <h3>{t("受入可能欄", "可接受", "Accept")}</h3>
              <span className={styles.sectionCount}>
                {t(
                  `${acceptedIds.length} 人`,
                  `${acceptedIds.length} 人`,
                  `${acceptedIds.length}`,
                )}
              </span>
            </div>
            {acceptedIds.length === 0 ? (
              <div className={styles.columnEmpty}>
                {t(
                  "上から1位・2位…の順に並びます",
                  "从上到下依次为第 1 位、第 2 位…",
                  "Ordered Rank 1, Rank 2, ... from top",
                )}
              </div>
            ) : (
              acceptedIds.map((id, idx) => {
                const card = byId.get(id)!;
                return (
                  <div
                    key={id}
                    className={styles.assignedCard}
                    draggable={!busy}
                    onDragStart={(e) => onDragStart(e, id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => onDropOnAcceptedCard(e, idx)}
                  >
                    <span className={styles.cardIdentity}>
                      <span className={styles.rankBadge}>
                        {t(`${idx + 1}位`, `第 ${idx + 1} 位`, `#${idx + 1}`)}
                      </span>
                      <span className={styles.cardLetter}>{card.id}</span>
                      <span className={styles.cardScore}>
                        {t(
                          `${card.value}点`,
                          `${card.value}分`,
                          `${card.value}`,
                        )}
                      </span>
                    </span>
                    <span className={styles.poolCardActions}>
                      <button
                        type="button"
                        className={`button secondary ${styles.btnMini}`}
                        aria-label={t("上へ", "上移", "Move up")}
                        disabled={busy || idx === 0}
                        onClick={() => moveUp(idx)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className={`button secondary ${styles.btnMini}`}
                        aria-label={t("下へ", "下移", "Move down")}
                        disabled={busy || idx === acceptedIds.length - 1}
                        onClick={() => moveDown(idx)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className={`button ${styles.btnDecline} ${styles.btnMini}`}
                        disabled={busy}
                        onClick={() => moveToDecline(id)}
                      >
                        {t("断る", "谢绝", "Decline")}
                      </button>
                      <button
                        type="button"
                        className={`button secondary ${styles.btnMini}`}
                        disabled={busy}
                        onClick={() => unassign(id)}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div
            className={`${styles.listColumn} ${styles.listColumnDecline} ${
              dragOver === "decline" ? styles.listColumnDrop : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver("decline");
            }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(e) => onDropColumn(e, "decline")}
          >
            <div className={styles.sectionHeaderRow}>
              <h3>{t("お断り欄", "谢绝", "Decline")}</h3>
              <span className={styles.sectionCount}>
                {t(
                  `${declinedIds.length} 人`,
                  `${declinedIds.length} 人`,
                  `${declinedIds.length}`,
                )}
              </span>
            </div>
            {declinedIds.length === 0 ? (
              <div className={styles.columnEmpty}>
                {t(
                  "ここに入れた候補からの応募は断ります",
                  "放入此栏的候选人申请将被谢绝",
                  "Applications from here are declined",
                )}
              </div>
            ) : (
              declinedIds.map((id) => {
                const card = byId.get(id)!;
                return (
                  <div
                    key={id}
                    className={styles.assignedCard}
                    draggable={!busy}
                    onDragStart={(e) => onDragStart(e, id)}
                  >
                    <span className={styles.cardIdentity}>
                      <span className={styles.cardLetter}>{card.id}</span>
                      <span className={styles.cardScore}>
                        {t(
                          `${card.value}点`,
                          `${card.value}分`,
                          `${card.value}`,
                        )}
                      </span>
                    </span>
                    <span className={styles.poolCardActions}>
                      <button
                        type="button"
                        className={`button ${styles.btnAccept} ${styles.btnMini}`}
                        disabled={busy}
                        onClick={() => moveToAccept(id)}
                      >
                        {t("受入可", "放入顺位", "Include")}
                      </button>
                      <button
                        type="button"
                        className={`button secondary ${styles.btnMini}`}
                        disabled={busy}
                        onClick={() => unassign(id)}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </ListingLayout>
      <div className="matching-actions">
        <button
          type="button"
          className="button primary"
          data-tour="confirm"
          disabled={busy || !allAssigned}
          onClick={() => onSubmit(acceptedIds)}
        >
          {t("この内容で確定する", "确认提交", "Confirm decision")}
        </button>
      </div>
    </div>
  );
}

function QuizPanel({
  kp,
  question,
  index,
  total,
  period,
  context,
  quizWrong,
  busy,
  onSubmitChoice,
  onSubmitNumeric,
}: {
  kp?: boolean;
  question: QuizQuestion;
  index: number;
  total: number;
  period: 1 | 2;
  context: WordingContext;
  quizWrong: boolean;
  busy: boolean;
  onSubmitChoice: (answer: 0 | 1 | 2) => void;
  onSubmitNumeric: (answer: [number, number, number]) => void;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const promptId = useId();
  const [choice, setChoice] = useStudentDraft<0 | 1 | 2 | null>("choice", null);
  const [nums, setNums] = useStudentDraft<[string, string, string]>("nums", [
    "",
    "",
    "",
  ]);

  const canSubmit =
    question.kind === "choice"
      ? choice !== null
      : nums.every((s) => s.trim() !== "" && /^\d+$/.test(s.trim()));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || busy) return;
    if (question.kind === "choice" && choice !== null) {
      onSubmitChoice(choice);
    } else if (question.kind === "numeric3") {
      onSubmitNumeric([
        Number(nums[0].trim()),
        Number(nums[1].trim()),
        Number(nums[2].trim()),
      ]);
    }
  };

  return (
    <section className="panel matching-card">
      <div className={styles.walkthroughHeader}>
        <h2>
          {kp
            ? t("確認テスト", "理解测试", "Quiz")
            : period === 1
              ? t("第1期 確認テスト", "第 1 阶段理解测试", "Period 1 quiz")
              : t("第2期 確認テスト", "第 2 阶段理解测试", "Period 2 quiz")}
        </h2>
        <span className={styles.walkthroughStep}>
          {t(
            `問 ${index + 1} / ${total}`,
            `第 ${index + 1} / ${total} 题`,
            `Q${index + 1} / ${total}`,
          )}
        </span>
      </div>
      {kp && question.id === 5 && (
        <aside className={styles.marketInfoBanner}>
          <p>
            {t(
              context === "job"
                ? "他社のロボットは応募者全員を選考対象にします。仮採用の枠は1人分で、評価点の高い人が残ります。"
                : "他のロボットは全員を対象にし、評価点の高い1人を保留します。",
              "其他机器人会考虑所有申请者。暂留名额只有一个，评分更高者留下。",
              "Other robots consider everyone. They hold just one applicant, keeping the higher score.",
            )}
          </p>
          <ol>
            <li>
              {t(
                "A（40点）が応募すると、Aを仮採用します。",
                "A（40 分）申请，暂留 A。",
                "A applies with 40 points. The robot holds A.",
              )}
            </li>
            <li>
              {t(
                "続いてB（80点）が応募すると、Bに交代します。",
                "随后 B（80 分）申请，B 替换 A。",
                "B then applies with 80 points and replaces A.",
              )}
            </li>
          </ol>
        </aside>
      )}
      <p id={promptId}>{question.prompt}</p>
      {question.kind === "numeric3" && question.showFourByFourRef && (
        <FourByFourReferenceTable context={context} />
      )}
      <form onSubmit={handleSubmit}>
        {question.kind === "choice" ? (
          <fieldset className={styles.rangeField} aria-labelledby={promptId}>
            {question.options.map((opt, idx) => (
              <label
                key={idx}
                className={`${styles.single} ${styles.quizOption}`}
              >
                <input
                  type="radio"
                  name={`quiz-${question.id}`}
                  checked={choice === idx}
                  onChange={() => setChoice(idx as 0 | 1 | 2)}
                />
                <span>{opt}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <div className={styles.numericQuizGrid}>
            {question.labels.map((lbl, idx) => (
              <label key={idx} className={styles.numericQuizRow}>
                <span>{lbl}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  placeholder={t("点数", "分数", "Points")}
                  value={nums[idx]}
                  onChange={(ev) => {
                    const next: [string, string, string] = [...nums];
                    next[idx] = ev.target.value.replace(/[^\d]/g, "");
                    setNums(next);
                  }}
                />
              </label>
            ))}
          </div>
        )}

        {quizWrong && (
          <p className={styles.quizHint} role="alert" aria-live="polite">
            {t(
              "もう一度確認してください：",
              "请再确认一下：",
              "Please check again: ",
            )}
            {question.explanation}
          </p>
        )}

        <div className="matching-actions">
          <button
            type="submit"
            className="button primary"
            disabled={busy || !canSubmit}
          >
            {t("回答を確認する", "提交答案", "Check answer")}
          </button>
        </div>
      </form>
    </section>
  );
}

function SoftPromptWatcher({
  format,
  softPromptSec,
  startedAt,
}: {
  format: ReportFormat;
  softPromptSec: number;
  startedAt: number;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [exceeded, setExceeded] = useState(false);

  useEffect(() => {
    const remaining = Math.max(
      0,
      startedAt + softPromptSec * 1000 - performance.now(),
    );
    const timer = setTimeout(() => setExceeded(true), remaining);
    return () => clearTimeout(timer);
  }, [startedAt, softPromptSec]);

  if (!exceeded) return null;
  return (
    <div className={styles.softPromptBanner} role="status" aria-live="polite">
      {format === "T" || format === "cutoff"
        ? t(
            "基準点を置く位置を決定してください。",
            "请选择分数线的位置。",
            "Choose where to place the cutoff.",
          )
        : t(
            "リストを決定してください",
            "请确定名单",
            "Please finalize your list",
          )}
    </div>
  );
}

function MarketCondition({ children }: { children: string }) {
  return (
    <p className={styles.marketNote}>
      {children.split(/(\d+)/).map((part, index) =>
        index % 2 === 1 ? (
          <strong className={styles.marketConditionNumber} key={index}>
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </p>
  );
}

function MarketDescription({
  n,
  m,
  k,
  context,
  format,
  marketType,
  yenPerPoint,
  practiceGuide,
}: {
  n: number;
  m?: number;
  k: number;
  context: WordingContext;
  format: ReportFormat;
  marketType?: MarketType;
  yenPerPoint?: number;
  practiceGuide?: "auto" | "manual";
}) {
  const t = translator(useExperimentLanguage());
  const titleId = useId();
  const job = context === "job";
  const people = t("人", "人", "");
  const receiverUnit = job ? t("社", "家", "") : people;
  const lineFormat = format === "T" || format === "cutoff";
  return (
    <>
      <section
        className={styles.marketOverview}
        aria-labelledby={titleId}
        data-tour="market"
      >
        <div className={styles.marketInfoBanner}>
          <div className={styles.marketInfoHeading}>
            <h3 id={titleId}>
              {t("市場情報", "市场信息", "Market information")}
            </h3>
            {yenPerPoint !== undefined && (
              <span className={styles.infoPill}>
                {t(
                  `1点＝${yenPerPoint}円`,
                  `1分＝${yenPerPoint}日元`,
                  `${yenPerPoint} JPY/pt`,
                )}
              </span>
            )}
          </div>
          <dl className={styles.marketFacts}>
            <dt>
              {job
                ? t("企業数", "企业数", "Firms")
                : t("受け手の数", "接收方数", "Receivers")}
            </dt>
            <dd>
              <strong>{n}</strong>
              {receiverUnit}
            </dd>
            <dt>
              {t("応募者数", job ? "应聘者数" : "申请者数", "Applicants")}
            </dt>
            <dd>
              <strong>{m ?? n}</strong>
              {people}
            </dd>
            <dt>
              {job
                ? t(
                    "就職希望リストの上限",
                    "每人可填报的公司数",
                    "Firms per preference list",
                  )
                : t(
                    "申込リストの上限",
                    "每人可填报的接收方数",
                    "Receivers per list",
                  )}
            </dt>
            <dd>
              <strong>{k}</strong>
              {receiverUnit}
            </dd>
          </dl>
        </div>
        {marketType === "large_1x" && (
          <MarketCondition>
            {context === "job"
              ? t(
                  `あなたの会社を就職希望リストに入れている応募者（候補）は、次の${CANDIDATE_COUNT}人です。あなたの会社は、候補がちょうど${CANDIDATE_COUNT}人になる企業の中から選ばれています。`,
                  `下面这 ${CANDIDATE_COUNT} 名应聘者将你的公司列入了求职志愿表。你的公司是从恰好有 ${CANDIDATE_COUNT} 名候选人的企业中随机抽取的。`,
                  `The following ${CANDIDATE_COUNT} applicants listed your firm. Your firm was drawn at random from firms with exactly ${CANDIDATE_COUNT} candidates.`,
                )
              : t(
                  `あなたを申込リストに入れている応募者（候補）は、次の${CANDIDATE_COUNT}人です。あなたは、候補がちょうど${CANDIDATE_COUNT}人の受け手の中から選ばれています。`,
                  `下面这 ${CANDIDATE_COUNT} 名申请者将你列入了申请清单。你是从恰好有 ${CANDIDATE_COUNT} 名候选人的接收方中随机抽取的。`,
                  `The following ${CANDIDATE_COUNT} applicants listed you. You were drawn at random from receivers with exactly ${CANDIDATE_COUNT} candidates.`,
                )}
          </MarketCondition>
        )}
        {format === "cutoff" && (
          <MarketCondition>
            {k === n
              ? job
                ? t(
                    "全員の就職希望リストにあなたの会社が含まれています。",
                    "所有应聘者都把你的公司列入了求职志愿表。",
                    "Every applicant’s preference list includes your firm.",
                  )
                : t(
                    "全員の申込リストにあなたが含まれています。",
                    "所有申请者都把你列入了申请清单。",
                    "Every applicant’s list includes you.",
                  )
              : job
                ? t(
                    `応募者は計${k}社しか応募を出せないため、あなたの会社にどのくらいの評価点の人が何人か応募してくるかわかりません。`,
                    `每名应聘者最多只能向 ${k} 家企业申请，因此你无法预先知道会有多少人向你的公司申请，也不知道他们的评分。`,
                    `Each applicant can apply to only ${k} firms. You cannot know in advance how many applicants will apply to your firm or what their scores will be.`,
                  )
                : t(
                    `各応募者は無作為に選んだ${k}人の受け手を申込リストに記入します。誰があなたをリストに入れているかは分かりません。`,
                    `每名申请者随机选择 ${k} 名接收方填入申请清单。你看不到哪些人把你列入了清单。`,
                    `Each applicant lists ${k} randomly chosen receivers. You cannot see which applicants listed you.`,
                  )}
          </MarketCondition>
        )}
      </section>
      <div className={styles.guideRow}>
        <p className={styles.methodInstruction}>
          <span className={`${styles.infoPill} ${styles.infoPillAccent}`}>
            {format === "cutoff"
              ? formatName(format, t)
              : lineFormat
                ? formatName("T", t)
                : t("リスト方式", "名单方式", "List format")}
          </span>{" "}
          {!lineFormat
            ? t(
                "受入可能な応募者を、受入可能欄に1位から順番にいれてください。受け入れできない応募者については、お断り欄にいれてください。",
                "请从第 1 位起，按优先顺序将可以接受的申请者放入「可接受」栏。其余申请者请放入「谢绝」栏。",
                "Place acceptable applicants in the Accept column in order, starting with your first choice. Place the remaining applicants in Decline.",
              )
            : context === "job"
              ? t(
                  "採用の基準点をどこに置くか選んでください。",
                  "请选择录用分数线的位置。",
                  "Choose where to place the hiring cutoff.",
                )
              : t(
                  "受け入れの基準点をどこに置くか選んでください。",
                  "请选择接受申请者的分数线位置。",
                  "Choose where to place the acceptance cutoff.",
                )}
        </p>
        {practiceGuide && (
          <DecisionTour
            format={format}
            context={context}
            n={n}
            k={k}
            startGuide={practiceGuide === "auto"}
          />
        )}
      </div>
    </>
  );
}

function DecisionHeader({
  decision,
  context,
}: {
  decision: NonNullable<ParticipantState["decision"]>;
  context: WordingContext;
}) {
  const { n, k, format, marketType, multiplier, yenPerPoint } = decision;
  const language = useExperimentLanguage();
  const t = translator(language);

  return (
    <div className={styles.ruleBody}>
      {multiplier === 3 && (
        <div className={styles.multiplierBand} role="status">
          <span>
            {t(
              `このブロックは 1点＝${yenPerPoint}円（通常の3倍）`,
              `本区块 1 分＝${yenPerPoint} 日元（常规的 3 倍）`,
              `This block pays ${yenPerPoint} JPY/pt (3x rate)`,
            )}
          </span>
        </div>
      )}

      <MarketDescription
        n={n}
        m={decision.m}
        k={k}
        context={context}
        format={format}
        marketType={marketType}
        yenPerPoint={multiplier === 3 ? undefined : yenPerPoint}
      />
    </div>
  );
}

export function RobotWaiting() {
  const language = useExperimentLanguage();
  const t = translator(language);
  return (
    <StudentWaitingCard>
      <p>
        {t(
          "実験が始まるまでこのままお待ちください。",
          "请在此稍候，等待实验开始。",
          "Please wait here until the experiment starts.",
        )}
      </p>
    </StudentWaitingCard>
  );
}

export function RobotParticipant({
  draftSeat = 0,
  ...props
}: Parameters<typeof ParticipantContent>[0] & { draftSeat?: number }) {
  const s = props.view.participant;
  const task = [s.version, s.stage, s.round, s.openedAt].join("/");
  return (
    <StudentTask bucket={"kojima." + draftSeat} task={task}>
      <ParticipantContent {...props} />
    </StudentTask>
  );
}
function ParticipantContent({
  demoReceipt,
  demo = false,
  view,
  onEvent,
  busy,
}: {
  demoReceipt?: import("@/lib/series-payment-row").StudentReceipt;
  demo?: boolean;
  view: Extract<RobotView, { role: "student" }>;
  onEvent: (version: number, event: RobotEvent) => Promise<void> | void;
  busy: boolean;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const s: ParticipantState = view.participant;
  const [guidedVersion, setGuidedVersion] = useState<number | null>(null);

  // Polling or editing a cutoff must not move the participant's viewport.
  useLayoutEffect(() => {
    if (!document.querySelector("dialog[open]")) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [s.stage, s.decision?.round, s.practice?.practiceIndex]);

  const send = (event: RobotEvent) => onEvent(s.version, event);
  function startActivity(type: "start_activity" | "read_p2", guided: boolean) {
    setGuidedVersion(guided ? s.version + 1 : null);
    send({ type });
  }

  if (view.phase === "waiting") {
    return <RobotWaiting />;
  }

  const stoppedEarly = view.phase === "finished" && s.completed < s.totalRounds;
  if (s.stage === "done" || stoppedEarly) {
    return (
      <KojimaCompletion
        demoReceipt={demoReceipt}
        osf={view.config.paymentPlan === "osf-v1"}
        demo={demo}
        completed={s.completed}
        total={s.totalRounds}
        summary={
          !stoppedEarly && view.config.showPayment ? s.summary : undefined
        }
      />
    );
  }

  const nextActivity = activityIntroHeading(s.stage, t);
  return (
    <div className={styles.kojimaWorkspace}>
      <progress
        className={styles.experimentProgress}
        aria-label={t(
          "実験全体の進捗",
          "实验整体进度",
          "Overall experiment progress",
        )}
        value={s.taskProgress.completed}
        max={s.taskProgress.total}
        style={{ ["--progress-segments" as string]: s.taskProgress.total }}
      />
      {s.stage === "extension_notice" && (
        <section className="panel matching-card">
          <h2>
            {t(
              `追加の${s.taskProgress.total}ラウンド`,
              `追加 ${s.taskProgress.total} 轮`,
              `${s.taskProgress.total} additional rounds`,
            )}
          </h2>
          <p>
            {t(
              `ここまでの36ラウンドは終わりです。続けて、追加の${s.taskProgress.total}ラウンドを行います。やり方はこれまでと同じです。`,
              `前36轮已完成。接下来按相同规则进行${s.taskProgress.total}轮。`,
              `You have completed 36 rounds. You will now play ${s.taskProgress.total} more rounds with the same rules.`,
            )}
          </p>
          <p>
            {t(
              `追加の${s.taskProgress.total}ラウンドからも、コンピュータが1ラウンドを無作為に選びます。選ばれたラウンドの得点は、報酬に加わります。`,
              `系统会从追加的${s.taskProgress.total}轮中再随机抽取1轮，该轮得分将用于计算追加报酬。`,
              `The computer will randomly select one of the ${s.taskProgress.total} additional rounds. Its score will count toward an additional bonus.`,
            )}
          </p>
          <div className="matching-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => send({ type: "start_activity" })}
            >
              {t("次へ", "下一步", "Next")}
            </button>
          </div>
        </section>
      )}
      {s.kp && s.stage === "intro_cutoff" && (
        <section className="panel matching-card">
          <CutoffRules
            rate={s.baseYenPerPoint}
            osf={view.config.paymentPlan === "osf-v1"}
            context={s.context}
            total={s.totalRounds}
          />
          <div className="matching-actions">
            <button
              className="button primary"
              disabled={busy}
              onClick={() => send({ type: "start_activity" })}
            >
              {t("次へ進む", "继续", "Continue")}
            </button>
          </div>
        </section>
      )}
      {s.block && (
        <section className="panel matching-card">
          <h2>
            {t(
              "ここから市場が変わります。",
              "即将进入新市场",
              "The market changes here",
            )}
          </h2>
          <div className={styles.marketInfoPills}>
            {[
              s.context === "job"
                ? t(
                    `企業数 ${s.block.n}社`,
                    `企业数 ${s.block.n} 家`,
                    `Firms ${s.block.n}`,
                  )
                : t(
                    `受け手 ${s.block.n}人`,
                    `接收方 ${s.block.n} 人`,
                    `Receivers ${s.block.n}`,
                  ),
              t(
                `応募者数 ${s.block.m ?? s.block.n}人`,
                `申请者 ${s.block.m ?? s.block.n} 人`,
                `Applicants ${s.block.m ?? s.block.n}`,
              ),
              view.config.regularityExtension && s.round >= CORE_ROUNDS
                ? t(
                    `リストの上限 ${s.block.k}社（全社）`,
                    `志愿上限 ${s.block.k} 家（全部）`,
                    `List limit: all ${s.block.k} firms`,
                  )
                : s.context === "job"
                  ? t(
                      `就職希望リストの上限 ${s.block.k}社`,
                      `每人可填报 ${s.block.k} 家`,
                      `Firms per list ${s.block.k}`,
                    )
                  : t(
                      `申込リストの上限 ${s.block.k}人`,
                      `每人可填报 ${s.block.k} 人`,
                      `Receivers per list ${s.block.k}`,
                    ),
            ].map((label) => (
              <span className={styles.infoPill} key={label}>
                {label}
              </span>
            ))}
          </div>
          <div className="matching-actions">
            <button
              className="button primary"
              disabled={busy}
              onClick={() => send({ type: "start_block" })}
            >
              {t("次へ進む", "继续", "Continue")}
            </button>
          </div>
        </section>
      )}
      {nextActivity && !(s.kp && s.stage === "intro_cutoff") && (
        <section
          className={
            s.kp ? `panel ${styles.practiceIntro}` : styles.activityIntro
          }
        >
          <h2 className={s.kp ? undefined : "panel"}>
            {s.kp
              ? t(
                  "練習は2ラウンドです",
                  "接下来练习两轮",
                  "Two practice rounds",
                )
              : nextActivity}
          </h2>
          <ActivityActions
            guide={
              s.kp && s.stage === "intro_practice_p1"
                ? "auto"
                : s.stage === "intro_practice_p1" ||
                    s.stage === "intro_practice_p2"
                  ? "optional"
                  : "off"
            }
            busy={busy}
            onContinue={(guided) => startActivity("start_activity", guided)}
          />
        </section>
      )}
      {s.stage === "quiz_p1" &&
        (() => {
          const questions = getPeriod1Quiz({
            locale: language,
            context: s.context,
            totalRounds: s.totalRounds,
            baseYenPerPoint: s.baseYenPerPoint,
            periodFormat: s.period1Format,
            firstPeriodCount: s.quizCount,
          });
          const q = questions[s.quizIndex];
          if (!q) return null;
          return (
            <QuizPanel
              kp={s.kp}
              key={`quiz_p1-${s.version}`}
              question={q}
              index={s.quizIndex}
              total={questions.length}
              period={1}
              context={s.context}
              quizWrong={s.quizWrong}
              busy={busy}
              onSubmitChoice={(answer) => send({ type: "quiz_p1", answer })}
              onSubmitNumeric={(answer) => send({ type: "quiz_p1", answer })}
            />
          );
        })()}

      {(s.stage === "practice_p1" || s.stage === "practice_p2") &&
        s.practice && (
          <section className="panel matching-card">
            <div className={styles.walkthroughHeader}>
              <h2>
                {s.kp
                  ? t(
                      `練習 ${s.practice.practiceIndex} / 2`,
                      `练习 ${s.practice.practiceIndex} / 2`,
                      `Practice ${s.practice.practiceIndex} / 2`,
                    )
                  : s.practice.period === 1
                    ? t(
                        "第1期 練習ラウンド",
                        "第 1 阶段练习轮",
                        "Period 1 practice",
                      )
                    : t(
                        "第2期 練習ラウンド",
                        "第 2 阶段练习轮",
                        "Period 2 practice",
                      )}
              </h2>
              <span className={styles.practicePill}>
                {t("無報酬・練習", "不计酬・练习", "Unpaid practice")}
              </span>
            </div>
            <MarketDescription
              n={s.practice.n}
              k={s.practice.k}
              context={s.context}
              format={s.practice.format}
              practiceGuide={guidedVersion === s.version ? "auto" : "manual"}
            />
            <DecisionInput
              key={s.practice.practiceIndex}
              histogram={s.practice.histogram}
              n={s.practice.n}
              k={s.practice.k}
              context={s.context}
              format={s.practice.format}
              candidates={s.practice.candidates}
              busy={busy}
              openedAt={s.openedAt}
              controls={view.controls}
              serverNow={view.serverNow}
              onSubmit={(acceptedIds, telemetry, cutoff) =>
                send({
                  type: "practice_submit",
                  cutoff,
                  acceptedIds,
                  ...telemetry,
                })
              }
            />
          </section>
        )}

      {(s.stage === "practice_p1_result" || s.stage === "practice_p2_result") &&
        s.practice?.result && (
          <section className="panel matching-card">
            <div className={styles.walkthroughHeader}>
              <h2>
                {t("練習ラウンドの結果", "练习轮结果", "Practice result")}
              </h2>
              <span className={styles.practicePill}>
                {t("無報酬・練習", "不计酬・练习", "Unpaid practice")}
              </span>
              <ResultTour cutoff={!!s.kp} />
            </div>
            <RoundFeedback
              candidates={s.practice.candidates}
              result={s.practice.result}
              context={s.context}
            />
            <div className="matching-actions">
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => send({ type: "practice_advance" })}
              >
                {s.kp && s.practice.practiceIndex === 1
                  ? t("次の練習へ", "下一轮练习", "Next practice round")
                  : s.practiceFirst && s.quizEnabled
                    ? t("確認テストへ進む", "进入理解测试", "Continue to quiz")
                    : t(
                        "本番へ進む",
                        "进入正式实验",
                        "Continue to main rounds",
                      )}
              </button>
            </div>
          </section>
        )}

      {s.stage === "decision" && s.decision && (
        <section className="panel matching-card">
          <DecisionHeader decision={s.decision} context={s.context} />
          <DecisionInput
            key={s.decision.round}
            n={s.decision.n}
            m={s.decision.m}
            k={s.decision.k}
            context={s.context}
            histogram={s.decision.histogram}
            format={s.decision.format}
            candidates={s.decision.candidates}
            busy={busy}
            openedAt={s.openedAt}
            controls={view.controls}
            serverNow={view.serverNow}
            softPromptSec={s.softPromptSec}
            onSubmit={(acceptedIds, telemetry, cutoff) =>
              send({
                type: "submit_decision",
                acceptedIds,
                cutoff,
                ...telemetry,
              })
            }
          />
        </section>
      )}

      {s.stage === "result" && s.result && (
        <section className="panel matching-card">
          <div className={styles.walkthroughHeader}>
            <h2>
              {t(
                `ラウンド ${s.result.round} の結果`,
                `第 ${s.result.round} 轮结果`,
                `Round ${s.result.round} result`,
              )}
            </h2>
          </div>

          <RoundFeedback
            candidates={s.result.candidates}
            result={s.result}
            context={s.context}
          />

          <div className="matching-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => send({ type: "advance" })}
            >
              {t("次へ進む", "继续", "Continue")}
            </button>
          </div>
        </section>
      )}

      {s.stage === "rules_p2" && (
        <RulesBriefingP2
          participant={s}
          busy={busy}
          onContinue={(guided) => startActivity("read_p2", guided)}
        />
      )}

      {s.stage === "quiz_p2" &&
        (() => {
          const questions = getPeriod2Quiz({
            secondPeriodCount: s.quizCount,
            locale: language,
            context: s.context,
            totalRounds: s.totalRounds,
            baseYenPerPoint: s.baseYenPerPoint,
            periodFormat: s.period2Format,
            firstPeriodCount: s.firstPeriodQuizCount ?? 9,
          });
          const q = questions[s.quizIndex];
          if (!q) return null;
          return (
            <QuizPanel
              key={`quiz_p2-${s.quizIndex}`}
              question={q}
              index={s.quizIndex}
              total={questions.length}
              period={2}
              context={s.context}
              quizWrong={s.quizWrong}
              busy={busy}
              onSubmitChoice={(answer) => send({ type: "quiz_p2", answer })}
              onSubmitNumeric={() => {}}
            />
          );
        })()}
    </div>
  );
}
