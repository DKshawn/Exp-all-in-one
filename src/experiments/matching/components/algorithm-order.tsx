"use client";

import { GripVertical } from "lucide-react";
import { useId, useRef, useState, type PointerEvent } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { ORDERS } from "../study";
import { shortName } from "./labels";
import styles from "./algorithm-order.module.css";

type Drag = {
  pointer: number;
  from: number;
  start: number;
  stride: number;
  offset: number;
};

export function AlgorithmOrder({
  order,
  disabled,
  onChange,
}: {
  order: number;
  disabled: boolean;
  onChange: (order: number) => void;
}) {
  const t = translator(useExperimentLanguage());
  const label = useId();
  const help = useId();
  const row = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const ignoreClick = useRef(false);
  const sequence = ORDERS[order];
  const last = sequence.length - 1;
  const hint = t(
    "ドラッグ、または移動する項目と移動先を順に選択。左右キーでも移動できます。",
    "拖动排序，或依次点击要移动的算法和目标位置。也可用左右方向键移动。",
    "Drag to reorder, select an algorithm and then its destination, or use the left and right arrow keys.",
  );

  function move(from: number, to: number) {
    setPicked(null);
    if (disabled || from === to || to < 0 || to > last) return;
    const next = [...sequence];
    next.splice(to, 0, ...next.splice(from, 1));
    // Keep the existing room and CSV order codes.
    const index = ORDERS.findIndex((s) => s.every((m, i) => m === next[i]));
    if (index !== -1) onChange(index);
    row.current?.querySelectorAll("button")[to].focus({ preventScroll: true });
  }

  function begin(e: PointerEvent<HTMLButtonElement>, from: number) {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    const buttons = row.current!.querySelectorAll("button");
    const stride =
      buttons[1].getBoundingClientRect().x -
      buttons[0].getBoundingClientRect().x;
    ignoreClick.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      pointer: e.pointerId,
      from,
      start: e.clientX,
      stride,
      offset: 0,
    });
  }

  function cancel() {
    ignoreClick.current = true;
    setPicked(null);
    setDrag(null);
  }

  const target = drag ? drag.from + Math.round(drag.offset / drag.stride) : -1;
  return (
    <div className={`field ${styles.field}`}>
      <span id={label}>
        {t("アルゴリズムの実施順", "算法进行顺序", "Algorithm order")}
      </span>
      <div
        ref={row}
        className={styles.row}
        role="group"
        aria-labelledby={label}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) cancel();
        }}
      >
        {sequence.map((method, i) => {
          const moving = drag?.from === i && drag.offset !== 0;
          let slot = i;
          if (drag) {
            if (drag.from === i) slot = target;
            else if (drag.from < i && i <= target) slot--;
            else if (drag.from > i && i >= target) slot++;
          }
          const offset = moving
            ? drag.offset
            : (slot - i) * (drag?.stride ?? 0);
          return (
            <button
              key={i}
              type="button"
              className={`button secondary ${styles.item}`}
              disabled={disabled}
              title={hint}
              aria-describedby={help}
              aria-pressed={picked === i}
              aria-keyshortcuts="ArrowLeft ArrowRight"
              data-moving={moving || undefined}
              style={
                offset ? { transform: `translateX(${offset}px)` } : undefined
              }
              onPointerDown={(e) => begin(e, i)}
              onPointerMove={(e) => {
                if (!drag || drag.pointer !== e.pointerId) return;
                const dx = e.clientX - drag.start;
                if (!ignoreClick.current && Math.abs(dx) < 5) return;
                ignoreClick.current = true;
                setPicked(null);
                const offset = Math.max(
                  -i * drag.stride,
                  Math.min((last - i) * drag.stride, dx),
                );
                setDrag({ ...drag, offset });
              }}
              onPointerUp={(e) => {
                if (!drag || drag.pointer !== e.pointerId) return;
                setDrag(null);
                if (ignoreClick.current) move(i, target);
              }}
              onLostPointerCapture={() => setDrag(null)}
              onPointerCancel={cancel}
              onClick={(e) => {
                if (e.detail && ignoreClick.current) return;
                if (picked === null) setPicked(i);
                else move(picked, i);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") cancel();
                if (drag || !["ArrowLeft", "ArrowRight"].includes(e.key))
                  return;
                e.preventDefault();
                move(i, i + (e.key === "ArrowLeft" ? -1 : 1));
              }}
            >
              <span className={styles.position} aria-hidden="true">
                {slot + 1}
              </span>
              {shortName(method)}
              <GripVertical aria-hidden="true" size={16} />
            </button>
          );
        })}
      </div>
      <span id={help} hidden>
        {hint}
      </span>
      <span aria-live="polite" className={styles.announcement}>
        {sequence.map(shortName).join(", ")}
      </span>
    </div>
  );
}
