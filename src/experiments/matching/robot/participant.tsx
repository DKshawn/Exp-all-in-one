"use client";

import { useEffect, useId, useState, type DragEvent } from "react";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { formatName, marketTypeName } from "../components/labels";
import styles from "../components/room.module.css";
import type { ReportFormat } from "./market";
import type {
  ActionEvent,
  ParticipantState,
  RobotEvent,
  RobotView,
} from "./protocol";
import {
  getPeriod1Quiz,
  getPeriod2Quiz,
  getVocab,
  type QuizQuestion,
  type WordingContext,
} from "./tasks";
import {
  FourByFourReferenceTable,
  RulesBriefingP2,
  RulesWalkthroughP1,
} from "./walkthrough";

type CardItem = { id: string; value: number };

function SubmissionSummary({
  candidates,
  acceptedIds,
  declinedIds,
}: {
  candidates: readonly CardItem[];
  acceptedIds: readonly string[];
  declinedIds: readonly string[];
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const valOf = new Map(candidates.map((c) => [c.id, c.value]));
  const fmt = (id: string) => {
    const v = valOf.get(id);
    return v !== undefined ? `${id}(${v})` : id;
  };
  return (
    <div className={styles.submissionRecap}>
      <p className={styles.stageNote}>
        <strong>{t("順位に入れた候補：", "放入顺位：", "Included: ")}</strong>
        {acceptedIds.length > 0
          ? acceptedIds.map(fmt).join(" › ")
          : t("なし", "无", "None")}
      </p>
      <p className={styles.stageNote}>
        <strong>{t("断った候補：", "谢绝：", "Declined: ")}</strong>
        {declinedIds.length > 0
          ? declinedIds.map(fmt).join("、")
          : t("なし", "无", "None")}
      </p>
    </div>
  );
}

function CounterfactualChart({
  cfPayoffs,
  excludedCount,
  rankError,
  realizedPayoff,
}: {
  cfPayoffs: readonly number[];
  excludedCount: number;
  rankError: boolean;
  realizedPayoff: number;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const L = cfPayoffs.length - 1;

  const rows = Array.from({ length: L + 1 }, (_, acceptCount) => {
    const e = L - acceptCount;
    return { acceptCount, e, pts: cfPayoffs[e] ?? 0 };
  });

  return (
    <div className={styles.ruleBody}>
      {rankError && (
        <>
          <div className={`${styles.cfRow} ${styles.cfRowActual}`}>
            <span className={styles.cfRowLabel}>
              {t("今回の提出（実際）", "您的实际提交", "Your actual list")}
            </span>
            <span className={styles.cfBarTrack} aria-hidden="true">
              <span
                className={styles.cfBarFill}
                style={{
                  width: `${Math.min(100, Math.max(0, realizedPayoff))}%`,
                }}
              />
            </span>
            <span className={styles.cfRowValue}>
              {t(
                `${realizedPayoff}点`,
                `${realizedPayoff}分`,
                `${realizedPayoff} pts`,
              )}
            </span>
          </div>
          <p className={styles.rankErrorNote}>
            {t(
              "実際の結果は上の提出順位でそのまま計算されました。下の棒グラフは「評価点の高い順に上から選んだ場合」の参考結果です。",
              "实际结果已严格按照上方您提交的顺位计算；下方柱状图仅展示「按评分从高到低依次保留」时的参考结果。",
              "Your actual outcome above was computed from your exact submitted ranking. The bars below show reference outcomes if ranked strictly from highest to lowest score.",
            )}
          </p>
        </>
      )}
      <h3>
        {t(
          "評価点の高い順に並べた場合の結果（参考）",
          "按评分从高到低依次保留的结果（参考）",
          "Reference: outcomes if ranked by score",
        )}
      </h3>
      <div className={styles.cfChart} role="list">
        {rows.map(({ acceptCount, e, pts }) => {
          const isChosen = !rankError && e === excludedCount;
          const label =
            acceptCount === 0
              ? t("全員断る（0人）", "全部谢绝（0人）", "Decline all (0)")
              : acceptCount === L
                ? t(
                    `全員入れる（${L}人）`,
                    `全部放入（${L}人）`,
                    `Include all (${L})`,
                  )
                : t(
                    `上 ${acceptCount}人 / 下 ${e}人`,
                    `上 ${acceptCount}人 / 下 ${e}人`,
                    `Top ${acceptCount} / decline ${e}`,
                  );
          return (
            <div
              key={acceptCount}
              role="listitem"
              className={`${styles.cfRow} ${isChosen ? styles.cfRowChosen : ""}`}
            >
              <span className={styles.cfRowLabel}>{label}</span>
              <span className={styles.cfBarTrack} aria-hidden="true">
                <span
                  className={styles.cfBarFill}
                  style={{ width: `${Math.min(100, Math.max(0, pts))}%` }}
                />
              </span>
              <span className={styles.cfRowValue}>
                {t(`${pts}点`, `${pts}分`, `${pts} pts`)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LineFormatPanel({
  candidates,
  busy,
  onSubmit,
}: {
  candidates: readonly CardItem[];
  busy: boolean;
  onSubmit: (
    acceptedIds: string[],
    actionLog: ActionEvent[],
    rtMs: number,
  ) => void;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [openedAt] = useState(() => Date.now());
  const [cutIndex, setCutIndex] = useState<number | null>(null);
  const [hoveredCut, setHoveredCut] = useState<number | null>(null);
  const [log, setLog] = useState<ActionEvent[]>([]);
  const L = candidates.length;

  const chooseCut = (acceptCount: number) => {
    const excludedCount = L - acceptCount;
    setCutIndex(acceptCount);
    setLog((prev) => [
      ...prev,
      { t: Math.max(0, Date.now() - openedAt), op: "cut", pos: excludedCount },
    ]);
  };

  const slotLabel = (acceptCount: number) => {
    const declineCount = L - acceptCount;
    if (acceptCount === 0) {
      return t("▲ 全員を断る（0人）", "▲ 全部谢绝（0人）", "▲ Decline all (0)");
    }
    if (declineCount === 0) {
      return t(
        `▼ 全員を順位に入れる（${L}人）`,
        `▼ 全部放入顺位（${L}人）`,
        `▼ Include all (${L})`,
      );
    }
    return t(
      `ここに線を引く（上 ${acceptCount}人 / 下 ${declineCount}人）`,
      `在此划线（上 ${acceptCount}人 / 下 ${declineCount}人）`,
      `Line here (top ${acceptCount} / bottom ${declineCount})`,
    );
  };

  const handleConfirm = () => {
    if (cutIndex === null) return;
    const acceptedIds = candidates.slice(0, cutIndex).map((c) => c.id);
    onSubmit(acceptedIds, log, Math.max(0, Date.now() - openedAt));
  };

  const effectiveCut = hoveredCut ?? cutIndex;
  const hasFocusOrSelection = hoveredCut !== null || cutIndex !== null;

  const renderSlot = (pos: number) => {
    const isSelected = cutIndex === pos;
    const isHovered = hoveredCut === pos;
    const isLockedVisible = isSelected && hoveredCut === null;
    const showBox = isHovered || isLockedVisible;
    const hideGuide = hasFocusOrSelection && !showBox;
    const label = slotLabel(pos);
    return (
      <button
        type="button"
        className={`${styles.cutSlot} ${
          isLockedVisible || (isSelected && isHovered)
            ? styles.cutSlotActive
            : isHovered
              ? styles.cutSlotPreview
              : hideGuide
                ? styles.cutSlotHidden
                : ""
        }`}
        aria-label={label}
        aria-pressed={isSelected}
        disabled={busy}
        onMouseEnter={() => setHoveredCut(pos)}
        onMouseLeave={() => setHoveredCut((cur) => (cur === pos ? null : cur))}
        onFocus={() => setHoveredCut(pos)}
        onBlur={() => setHoveredCut((cur) => (cur === pos ? null : cur))}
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
      <p className={styles.stageNote}>
        {t(
          "カードの間や上下の点線にカーソルを合わせてクリックし、線を1本選んで確定してください（初期位置はありません）。",
          "将鼠标移至卡片之间或上下的虚线处并点击，选择 1 个划线位置后确认（无默认位置）。",
          "Hover any dashed line above, between, or below cards and click to place 1 line before confirming (no default).",
        )}
      </p>
      <div className={styles.lineDeck} onMouseLeave={() => setHoveredCut(null)}>
        {renderSlot(0)}
        {candidates.map((card, i) => {
          const status =
            effectiveCut === null
              ? "none"
              : i < effectiveCut
                ? "accept"
                : "decline";
          return (
            <div key={card.id} className={styles.lineDeckItem}>
              <div
                className={`${styles.lineCard} ${
                  status === "accept"
                    ? styles.lineCardAccept
                    : status === "decline"
                      ? styles.lineCardDecline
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
                <span
                  className={`${styles.cardStatus} ${
                    status === "accept"
                      ? styles.cardStatusAccept
                      : status === "decline"
                        ? styles.cardStatusDecline
                        : "muted"
                  }`}
                >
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

      {cutIndex !== null && (
        <div className={styles.selectionSummaryBar} role="status">
          <span>
            {t(
              `上の ${cutIndex} 人を順位に入れ、下の ${L - cutIndex} 人を断ります`,
              `上方 ${cutIndex} 人放入顺位，下方 ${L - cutIndex} 人谢绝`,
              `Include top ${cutIndex}, decline bottom ${L - cutIndex}`,
            )}
          </span>
        </div>
      )}

      <div className="matching-actions">
        <button
          type="button"
          className="button primary"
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
  isSorted,
  busy,
  onSubmit,
}: {
  candidates: readonly CardItem[];
  isSorted: boolean;
  busy: boolean;
  onSubmit: (
    acceptedIds: string[],
    actionLog: ActionEvent[],
    rtMs: number,
  ) => void;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [openedAt] = useState(() => Date.now());
  const [acceptedIds, setAcceptedIds] = useState<string[]>([]);
  const [declinedIds, setDeclinedIds] = useState<string[]>([]);
  const [log, setLog] = useState<ActionEvent[]>([]);
  const [dragOver, setDragOver] = useState<"accept" | "decline" | null>(null);

  const byId = new Map(candidates.map((c) => [c.id, c]));
  const assignedSet = new Set([...acceptedIds, ...declinedIds]);
  const pool = candidates.filter((c) => !assignedSet.has(c.id));

  const recordOp = (op: ActionEvent["op"], cardId?: string, pos?: number) => {
    setLog((prev) => [
      ...prev,
      {
        t: Math.max(0, Date.now() - openedAt),
        op,
        ...(cardId !== undefined ? { cardId } : {}),
        ...(pos !== undefined ? { pos } : {}),
      },
    ]);
  };

  const moveToAccept = (cardId: string) => {
    setDeclinedIds((prev) => prev.filter((id) => id !== cardId));
    setAcceptedIds((prev) => {
      if (prev.includes(cardId)) return prev;
      const next = [...prev, cardId];
      recordOp("accept", cardId, next.length);
      return next;
    });
  };

  const moveToDecline = (cardId: string) => {
    setAcceptedIds((prev) => prev.filter((id) => id !== cardId));
    setDeclinedIds((prev) => {
      if (prev.includes(cardId)) return prev;
      recordOp("decline", cardId);
      return [...prev, cardId];
    });
  };

  const unassign = (cardId: string) => {
    setAcceptedIds((prev) => prev.filter((id) => id !== cardId));
    setDeclinedIds((prev) => prev.filter((id) => id !== cardId));
    recordOp("unassign", cardId);
  };

  const moveUp = (index: number) => {
    if (index <= 0) return;
    setAcceptedIds((prev) => {
      const next = [...prev];
      const cardId = next[index];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      recordOp("move_up", cardId, index);
      return next;
    });
  };

  const moveDown = (index: number) => {
    setAcceptedIds((prev) => {
      if (index < 0 || index >= prev.length - 1) return prev;
      const next = [...prev];
      const cardId = next[index];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      recordOp("move_down", cardId, index + 2);
      return next;
    });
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
    setAcceptedIds((prev) => {
      const filtered = prev.filter((id) => id !== cardId);
      const insertAt = Math.min(targetIndex, filtered.length);
      filtered.splice(insertAt, 0, cardId);
      recordOp("reorder", cardId, insertAt + 1);
      return filtered;
    });
  };

  const allAssigned = pool.length === 0;

  return (
    <div className={styles.ruleBody}>
      <p className={styles.stageNote}>
        {isSorted
          ? t(
              "カードは評価点の高い順に並んでいます。すべてのカードを「順位に入れる」か「断る」の欄に移すと確定できます。",
              "卡片已按评分从高到低排列。将全部卡片移入“放入顺位”或“谢绝”栏后即可确认。",
              "Cards are pre-sorted highest to lowest. Place all cards into 'Include in ranking' or 'Decline' to confirm.",
            )
          : t(
              "カードは無作為な順に並んでいます。すべてを「順位に入れる」か「断る」の欄に移し、順位を決めてから確定してください。",
              "卡片按随机顺序排列。请将全部卡片移入“放入顺位”或“谢绝”栏并排好顺序后确认。",
              "Cards are shown in random order. Place all cards into 'Include in ranking' (ordered) or 'Decline' before confirming.",
            )}
      </p>

      <div className={styles.poolSection}>
        <div className={styles.sectionHeaderRow}>
          <h3>
            {t("未振り分けの候補", "未分配候选人", "Unassigned candidates")}
          </h3>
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
                    {t("順位へ", "放入顺位", "Include")}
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

      <div className={styles.listColumns}>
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
            <h3>{t("順位に入れる", "放入顺位", "Include in ranking")}</h3>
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
                      {t(`${card.value}点`, `${card.value}分`, `${card.value}`)}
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
            <h3>{t("断る", "谢绝", "Decline")}</h3>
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
                      {t(`${card.value}点`, `${card.value}分`, `${card.value}`)}
                    </span>
                  </span>
                  <span className={styles.poolCardActions}>
                    <button
                      type="button"
                      className={`button ${styles.btnAccept} ${styles.btnMini}`}
                      disabled={busy}
                      onClick={() => moveToAccept(id)}
                    >
                      {t("順位へ", "放入顺位", "Include")}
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

      <div className={styles.selectionSummaryBar} role="status">
        <span>
          {t(
            `順位に入れる: ${acceptedIds.length} 人 ／ 断る: ${declinedIds.length} 人 ／ 未振り分け: ${pool.length} 人`,
            `放入顺位：${acceptedIds.length} 人 ／ 谢绝：${declinedIds.length} 人 ／ 未分配：${pool.length} 人`,
            `Include: ${acceptedIds.length} / Decline: ${declinedIds.length} / Left: ${pool.length}`,
          )}
        </span>
      </div>

      <div className="matching-actions">
        <button
          type="button"
          className="button primary"
          disabled={busy || !allAssigned}
          onClick={() =>
            onSubmit(acceptedIds, log, Math.max(0, Date.now() - openedAt))
          }
        >
          {t("この内容で確定する", "确认提交", "Confirm decision")}
        </button>
      </div>
    </div>
  );
}

function QuizPanel({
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
  const [choice, setChoice] = useState<0 | 1 | 2 | null>(null);
  const [nums, setNums] = useState<[string, string, string]>(["", "", ""]);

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
          {period === 1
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
  softPromptSec,
  onOver,
}: {
  softPromptSec: number | null;
  onOver: () => void;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const [exceeded, setExceeded] = useState(false);

  useEffect(() => {
    if (!softPromptSec || softPromptSec <= 0) return;
    const timer = setTimeout(() => {
      setExceeded(true);
      onOver();
    }, softPromptSec * 1000);
    return () => clearTimeout(timer);
  }, [softPromptSec, onOver]);

  if (!exceeded) return null;
  return (
    <div className={styles.softPromptBanner} role="status" aria-live="polite">
      {t("決定してください", "请做出决定", "Please submit your decision")}
    </div>
  );
}

function DecisionHeader({
  period,
  blockIndex,
  roundInBlock,
  blockSize,
  round,
  totalRounds,
  n,
  k,
  candidateCount,
  multiplier,
  yenPerPoint,
  format,
  context,
}: {
  period: 1 | 2;
  blockIndex: 1 | 2 | 3;
  roundInBlock: number;
  blockSize: number;
  round: number;
  totalRounds: number;
  n: number;
  k: number;
  candidateCount: number;
  multiplier: 1 | 3;
  yenPerPoint: number;
  format: ReportFormat;
  context: WordingContext;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const v = getVocab(language, context);

  return (
    <div className={styles.ruleBody}>
      <div className={styles.roundProgress}>
        <div className={styles.roundProgressHeader}>
          <label htmlFor="kojima-progress">
            {t(
              `第${period}期 · ブロック ${blockIndex}/3 · ラウンド ${round}/${totalRounds}`,
              `第 ${period} 阶段 · 区块 ${blockIndex}/3 · 第 ${round}/${totalRounds} 轮`,
              `Period ${period} · Block ${blockIndex}/3 · Round ${round}/${totalRounds}`,
            )}
          </label>
          <span className={styles.sectionCount}>
            {t(
              `ブロック内 ${roundInBlock}/${blockSize}`,
              `区块内 ${roundInBlock}/${blockSize}`,
              `In block ${roundInBlock}/${blockSize}`,
            )}
          </span>
        </div>
        <progress
          id="kojima-progress"
          value={round}
          max={totalRounds}
          style={{ ["--round-segments" as string]: totalRounds }}
        />
      </div>

      {multiplier === 3 && (
        <div className={styles.multiplierBand} role="status">
          <span>
            {t(
              `このブロックは 1点＝${yenPerPoint}円（通常の3倍）`,
              `本区块 1 分＝${yenPerPoint} 日元（常规的 3 倍）`,
              `This block pays ${yenPerPoint} JPY/pt (3x rate)`,
            )}
          </span>
          <span>3×</span>
        </div>
      )}

      <div className={styles.marketInfoBanner}>
        <div className={styles.marketInfoPills}>
          <span className={`${styles.infoPill} ${styles.infoPillAccent}`}>
            {formatName(format, t)}
          </span>
          <span
            className={`${styles.infoPill} ${multiplier === 3 ? styles.infoPillSell : ""}`}
          >
            {t(
              `1点＝${yenPerPoint}円`,
              `1分＝${yenPerPoint}日元`,
              `${yenPerPoint} JPY/pt`,
            )}
          </span>
          <span className={styles.infoPill}>
            {t(
              `${v.firm} ${n}・${v.applicant} ${n}人`,
              `${v.firm} ${n}・${v.applicant} ${n}人`,
              `${n} ${v.firm}s · ${n} ${v.applicant}s`,
            )}
          </span>
          <span className={styles.infoPill}>
            {t(
              `${v.wishList} ${k}`,
              `${v.wishList} ${k}${context === "job" ? "家" : "个"}`,
              `List length ${k}`,
            )}
          </span>
        </div>
        <p>
          {t(
            `${v.firm}${n}・${v.applicant}${n}人。各${v.applicant}は${k}か所を${v.wishList}に入れて応募します。${v.myFirm}を${v.wishList}に入れている${v.applicant}（${v.candidate}）は次の${candidateCount}人です。${v.slot}です。`,
            `${v.firm} ${n} ${context === "job" ? "家" : "个"}、${v.applicant} ${n} 人。每位${v.applicant}在${v.wishList}中填报 ${k} ${context === "job" ? "家" : "个"}。将${v.myFirm}列入${v.wishList}的${v.candidate}为以下 ${candidateCount} 人，名额为${v.slot}。`,
            `${n} ${v.firm}s and ${n} ${v.applicant}s; each lists ${k}. Your ${candidateCount} ${v.candidate}s are shown below (${v.slot}).`,
          )}
        </p>
      </div>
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
  view,
  onEvent,
  busy,
}: {
  view: Extract<RobotView, { role: "student" }>;
  onEvent: (version: number, event: RobotEvent) => Promise<void> | void;
  busy: boolean;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const s: ParticipantState = view.participant;
  const v = getVocab(language, s.context);
  const [over90s, setOver90s] = useState(false);

  const send = (event: RobotEvent) => onEvent(s.version, event);

  if (view.phase === "waiting") {
    return <RobotWaiting />;
  }

  if (view.phase === "finished" && s.stage !== "done") {
    return (
      <section className="panel matching-card">
        <h2>{t("実験は終了しました", "实验已结束", "Session finished")}</h2>
        <p className="muted">
          {t(
            "担当教員の案内をお待ちください。",
            "请等待主试老师进一步说明。",
            "Please wait for instructions from the experimenter.",
          )}
        </p>
      </section>
    );
  }

  return (
    <div className={styles.kojimaWorkspace}>
      {s.stage === "rules_p1" && (
        <RulesWalkthroughP1
          context={s.context}
          period1Format={s.period1Format}
          totalRounds={s.totalRounds}
          baseYenPerPoint={s.baseYenPerPoint}
          quizEnabled={s.quizEnabled}
          practiceEnabled={s.practiceEnabled}
          busy={busy}
          onStart={() => send({ type: "read_p1" })}
        />
      )}

      {s.stage === "quiz_p1" &&
        (() => {
          const questions = getPeriod1Quiz({
            locale: language,
            context: s.context,
            totalRounds: s.totalRounds,
            baseYenPerPoint: s.baseYenPerPoint,
            periodFormat: s.period1Format,
          });
          const q = questions[s.quizIndex];
          if (!q) return null;
          return (
            <QuizPanel
              key={`quiz_p1-${s.quizIndex}`}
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
                {s.practice.period === 1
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
            <div className={styles.marketInfoBanner}>
              <div className={styles.marketInfoPills}>
                <span className={`${styles.infoPill} ${styles.infoPillAccent}`}>
                  {formatName(s.practice.format, t)}
                </span>
                <span className={styles.infoPill}>
                  {t(
                    `${v.firm} ${s.practice.n}・${v.applicant} ${s.practice.n}人（練習用）`,
                    `${v.firm} ${s.practice.n}・${v.applicant} ${s.practice.n}人（练习用）`,
                    `${s.practice.n} ${v.firm}s · ${s.practice.n} ${v.applicant}s (practice)`,
                  )}
                </span>
              </div>
              <p className={styles.stageNote}>
                {t(
                  "本番と異なる8人の練習市場です。操作手順を確認してください（報酬には使われません）。",
                  "这是 8 人练习市场，用于熟悉输入操作（不计入报酬）。",
                  "This is an 8-candidate practice market to try the input controls (unpaid).",
                )}
              </p>
            </div>
            {s.practice.format === "T" ? (
              <LineFormatPanel
                key={`practice-${s.practice.period}`}
                candidates={s.practice.candidates}
                busy={busy}
                onSubmit={(acceptedIds, actionLog, rtMs) =>
                  send({
                    type: "practice_submit",
                    acceptedIds,
                    actionLog,
                    rtMs,
                  })
                }
              />
            ) : (
              <ListFormatPanel
                key={`practice-${s.practice.period}`}
                candidates={s.practice.candidates}
                isSorted={false}
                busy={busy}
                onSubmit={(acceptedIds, actionLog, rtMs) =>
                  send({
                    type: "practice_submit",
                    acceptedIds,
                    actionLog,
                    rtMs,
                  })
                }
              />
            )}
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
            </div>
            <div className={styles.marketInfoBanner}>
              <p className={styles.cardScore}>
                {s.practice.result.matchedId
                  ? t(
                      `評価点 ${s.practice.result.payoff} 点の${v.applicant}（記号 ${s.practice.result.matchedId}）で${v.confirmVerb}しました。`,
                      `已最终确定评分为 ${s.practice.result.payoff} 分的${v.applicant}（编号 ${s.practice.result.matchedId}）。`,
                      `Finalized with ${v.applicant} ${s.practice.result.matchedId} (${s.practice.result.payoff} points).`,
                    )
                  : t(
                      `誰も確定できませんでした（0点）。`,
                      `无人最终确定（0 分）。`,
                      `Nobody was finalized (0 points).`,
                    )}
              </p>
              <SubmissionSummary
                candidates={s.practice.candidates}
                acceptedIds={s.practice.result.acceptedIds}
                declinedIds={s.practice.result.declinedIds}
              />
            </div>
            <CounterfactualChart
              cfPayoffs={s.practice.result.cfPayoffs}
              excludedCount={s.practice.result.excludedCount}
              rankError={s.practice.result.rankError}
              realizedPayoff={s.practice.result.payoff}
            />
            <div className="matching-actions">
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => send({ type: "practice_advance" })}
              >
                {t("本番へ進む", "进入正式实验", "Continue to main rounds")}
              </button>
            </div>
          </section>
        )}

      {s.stage === "block_intro" && s.upcomingBlock && (
        <section className="panel matching-card">
          <div className={styles.walkthroughHeader}>
            <h2>
              {t(
                `第${s.upcomingBlock.period}期 ブロック ${s.upcomingBlock.blockIndex}/3`,
                `第 ${s.upcomingBlock.period} 阶段 区块 ${s.upcomingBlock.blockIndex}/3`,
                `Period ${s.upcomingBlock.period} · Block ${s.upcomingBlock.blockIndex}/3`,
              )}
            </h2>
            <span className={styles.blockIntroBadge}>
              {formatName(s.upcomingBlock.periodFormat, t)}
            </span>
          </div>

          {s.upcomingBlock.multiplier === 3 && (
            <div className={styles.multiplierBand} role="status">
              <span>
                {t(
                  `このブロックは 1点＝${s.upcomingBlock.yenPerPoint}円（通常の3倍）`,
                  `本区块 1 分＝${s.upcomingBlock.yenPerPoint} 日元（常规的 3 倍）`,
                  `This block pays ${s.upcomingBlock.yenPerPoint} JPY/pt (3x rate)`,
                )}
              </span>
              <span>3×</span>
            </div>
          )}

          <div className={styles.blockIntroCard}>
            <div className={styles.marketInfoPills}>
              <span className={styles.infoPill}>
                {t(
                  `${v.firm} ${s.upcomingBlock.n}・${v.applicant} ${s.upcomingBlock.n}人`,
                  `${v.firm} ${s.upcomingBlock.n}・${v.applicant} ${s.upcomingBlock.n}人`,
                  `${s.upcomingBlock.n} ${v.firm}s · ${s.upcomingBlock.n} ${v.applicant}s`,
                )}
              </span>
              <span className={styles.infoPill}>
                {t(
                  `${v.wishList} ${s.upcomingBlock.k}`,
                  `${v.wishList} ${s.upcomingBlock.k}家`,
                  `List length ${s.upcomingBlock.k}`,
                )}
              </span>
              <span className={styles.infoPill}>
                {t(
                  `全 ${s.upcomingBlock.blockSize} ラウンド`,
                  `共 ${s.upcomingBlock.blockSize} 轮`,
                  `${s.upcomingBlock.blockSize} rounds`,
                )}
              </span>
              <span
                className={`${styles.infoPill} ${
                  s.upcomingBlock.multiplier === 3 ? styles.infoPillSell : ""
                }`}
              >
                {t(
                  `1点＝${s.upcomingBlock.yenPerPoint}円`,
                  `1分＝${s.upcomingBlock.yenPerPoint}日元`,
                  `${s.upcomingBlock.yenPerPoint} JPY/pt`,
                )}
              </span>
            </div>
            <p>
              {s.upcomingBlock.marketType === "large_1x"
                ? t(
                    `次の${s.upcomingBlock.blockSize}ラウンドは大きな市場（${v.firm}2000・${v.applicant}2000人、各${v.applicant}は無作為に10か所へ応募）です。画面に表示される${v.candidate}は毎回10人です。`,
                    `接下来的 ${s.upcomingBlock.blockSize} 轮为大市场（2000 ${s.context === "job" ? "家" : "个"}${v.firm}、2000 名${v.applicant}，每人随机填报 10 ${s.context === "job" ? "家" : "个"}）。每轮屏幕显示 10 名${v.candidate}。`,
                    `The next ${s.upcomingBlock.blockSize} rounds are large markets (2,000 each, each listing 10 at random). You will see 10 ${v.candidate}s each round.`,
                  )
                : t(
                    `次の${s.upcomingBlock.blockSize}ラウンドは小さな市場（${v.firm}10・${v.applicant}10人、各${v.applicant}が全員に応募）です。画面に表示される${v.candidate}は毎回10人です。`,
                    `接下来的 ${s.upcomingBlock.blockSize} 轮为小市场（10 ${s.context === "job" ? "家" : "个"}${v.firm}、10 名${v.applicant}，每人填报全部 10 ${s.context === "job" ? "家" : "个"}）。每轮屏幕显示 10 名${v.candidate}。`,
                    `The next ${s.upcomingBlock.blockSize} rounds are small markets (10 each, each listing all 10). You will see 10 ${v.candidate}s each round.`,
                  )}
            </p>
            {s.upcomingBlock.hasMixedLS && (
              <p className={styles.stageNote}>
                {t(
                  "このブロックでは、最初のカードが無作為な順で並ぶラウンドと、評価点の高い順で並ぶラウンドの両方があります。",
                  "本区块中既包含初始卡片乱序排列的轮次，也包含初始卡片按评分降序排列的轮次。",
                  "This block mixes rounds where cards start in random order and rounds where cards start sorted highest to lowest.",
                )}
              </p>
            )}
          </div>

          <div className="matching-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => {
                setOver90s(false);
                send({ type: "start_block" });
              }}
            >
              {t("このブロックを始める", "开始本区块", "Start this block")}
            </button>
          </div>
        </section>
      )}

      {s.stage === "decision" && s.decision && (
        <section className="panel matching-card">
          <DecisionHeader
            period={s.decision.period}
            blockIndex={s.decision.blockIndex}
            roundInBlock={s.decision.roundInBlock}
            blockSize={s.decision.blockSize}
            round={s.decision.round}
            totalRounds={s.totalRounds}
            n={s.decision.n}
            k={s.decision.k}
            candidateCount={s.decision.candidates.length}
            multiplier={s.decision.multiplier}
            yenPerPoint={s.decision.yenPerPoint}
            format={s.decision.format}
            context={s.context}
          />
          <SoftPromptWatcher
            key={`soft-${s.decision.round}`}
            softPromptSec={s.softPromptSec}
            onOver={() => setOver90s(true)}
          />
          {s.decision.format === "T" ? (
            <LineFormatPanel
              key={`dec-${s.decision.round}`}
              candidates={s.decision.candidates}
              busy={busy}
              onSubmit={(acceptedIds, actionLog, rtMs) =>
                send({
                  type: "submit_decision",
                  acceptedIds,
                  actionLog,
                  rtMs,
                  over90s,
                })
              }
            />
          ) : (
            <ListFormatPanel
              key={`dec-${s.decision.round}`}
              candidates={s.decision.candidates}
              isSorted={s.decision.format === "LS"}
              busy={busy}
              onSubmit={(acceptedIds, actionLog, rtMs) =>
                send({
                  type: "submit_decision",
                  acceptedIds,
                  actionLog,
                  rtMs,
                  over90s,
                })
              }
            />
          )}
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
            <span className={styles.infoPill}>
              {t(
                `1点＝${s.result.yenPerPoint}円`,
                `1分＝${s.result.yenPerPoint}日元`,
                `${s.result.yenPerPoint} JPY/pt`,
              )}
            </span>
          </div>

          <div className={styles.marketInfoBanner}>
            <p className={styles.cardScore}>
              {s.result.matchedId
                ? t(
                    `評価点 ${s.result.payoff} 点の${v.applicant}（記号 ${s.result.matchedId}）で${v.confirmVerb}しました`,
                    `评分为 ${s.result.payoff} 分的${v.applicant}（编号 ${s.result.matchedId}）已${v.confirmVerb}`,
                    `Finalized with ${v.applicant} ${s.result.matchedId} (${s.result.payoff} points)`,
                  )
                : t(
                    "誰も確定できませんでした（0点）",
                    "无人最终确定（0 分）",
                    "Nobody was finalized (0 points)",
                  )}
            </p>
            <SubmissionSummary
              candidates={s.result.candidates}
              acceptedIds={s.result.acceptedIds}
              declinedIds={s.result.declinedIds}
            />
          </div>

          <CounterfactualChart
            cfPayoffs={s.result.cfPayoffs}
            excludedCount={s.result.excludedCount}
            rankError={s.result.rankError}
            realizedPayoff={s.result.payoff}
          />

          <div className="matching-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => {
                setOver90s(false);
                send({ type: "advance" });
              }}
            >
              {s.result.round === s.totalRounds
                ? t("支払い結果を見る", "查看报酬结算", "View payment result")
                : t("次へ進む", "继续下一轮", "Next")}
            </button>
          </div>
        </section>
      )}

      {s.stage === "rules_p2" && (
        <RulesBriefingP2
          context={s.context}
          period2Format={s.period2Format}
          quizEnabled={s.quizEnabled}
          practiceEnabled={s.practiceEnabled}
          busy={busy}
          onContinue={() => send({ type: "read_p2" })}
        />
      )}

      {s.stage === "quiz_p2" &&
        (() => {
          const questions = getPeriod2Quiz({
            locale: language,
            context: s.context,
            totalRounds: s.totalRounds,
            baseYenPerPoint: s.baseYenPerPoint,
            periodFormat: s.period2Format,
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

      {s.stage === "done" && s.summary && (
        <section className="panel matching-card">
          <h2>
            {t(
              "実験完了・成績報酬",
              "实验完成・绩效报酬",
              "Experiment complete",
            )}
          </h2>
          <p className={styles.stageNote}>
            {t(
              `全${s.totalRounds}ラウンドから無作為に1ラウンドが抽選されました。`,
              `已从全部 ${s.totalRounds} 轮正式实验中随机抽取 1 轮用于结算。`,
              `One round was randomly drawn from all ${s.totalRounds} main rounds for payment.`,
            )}
          </p>
          <div className={styles.summaryGrid}>
            <div className={styles.summaryRow}>
              <span>
                {t("抽選されたラウンド", "抽中的轮次", "Selected round")}
              </span>
              <strong>
                {t(
                  `第 ${s.summary.paidRound} ラウンド（第${s.summary.paidPeriod ?? "-"}期）`,
                  `第 ${s.summary.paidRound} 轮（第 ${s.summary.paidPeriod ?? "-"} 阶段）`,
                  `Round ${s.summary.paidRound} (Period ${s.summary.paidPeriod ?? "-"})`,
                )}
              </strong>
            </div>
            {s.summary.paidMarketType && (
              <div className={styles.summaryRow}>
                <span>{t("市場・方式", "市场与方式", "Market & format")}</span>
                <strong>
                  {marketTypeName(s.summary.paidMarketType, t)}
                  {s.summary.paidFormat
                    ? ` · ${formatName(s.summary.paidFormat, t)}`
                    : ""}
                </strong>
              </div>
            )}
            <div className={styles.summaryRow}>
              <span>{t("そのラウンドの得点", "该轮得分", "Round score")}</span>
              <strong>
                {t(
                  `${s.summary.paidPoints} 点`,
                  `${s.summary.paidPoints} 分`,
                  `${s.summary.paidPoints} pts`,
                )}
              </strong>
            </div>
            <div className={styles.summaryRow}>
              <span>{t("換算レート", "兑换率", "Exchange rate")}</span>
              <strong>
                {t(
                  `1点 ＝ ${s.summary.yenPerPoint} 円${s.summary.paidMultiplier === 3 ? "（3倍）" : ""}`,
                  `1分 ＝ ${s.summary.yenPerPoint} 日元${s.summary.paidMultiplier === 3 ? "（3倍）" : ""}`,
                  `${s.summary.yenPerPoint} JPY/pt${s.summary.paidMultiplier === 3 ? " (3x)" : ""}`,
                )}
              </strong>
            </div>
            <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
              <span>{t("成績報酬", "绩效报酬", "Performance payment")}</span>
              <strong>
                {t(
                  `${s.summary.paidYen.toLocaleString()} 円`,
                  `${s.summary.paidYen.toLocaleString()} 日元`,
                  `${s.summary.paidYen.toLocaleString()} JPY`,
                )}
              </strong>
            </div>
            {s.summary.totalQuizQuestions > 0 && (
              <div className={styles.summaryRow}>
                <span>
                  {t(
                    "確認テスト初回正答",
                    "理解测试首次答对",
                    "Quiz first-try correct",
                  )}
                </span>
                <strong>
                  {s.summary.quizFirstTryCorrect} /{" "}
                  {s.summary.totalQuizQuestions}
                </strong>
              </div>
            )}
          </div>
          <p className={styles.stageNote}>
            {t(
              "この画面のまま、担当教員の案内をお待ちください。",
              "请保持当前页面，等待主试老师进一步指示。",
              "Please keep this screen open and wait for the experimenter.",
            )}
          </p>
        </section>
      )}
    </div>
  );
}
