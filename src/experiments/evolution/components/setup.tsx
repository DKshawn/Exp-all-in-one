"use client";
import { useFormReady } from "@/components/use-form-ready";
import { useDemoStep } from "@/components/series-step";
import { useSeriesPreset, useSeriesStep } from "@/components/series-step";
import {
  EntryFieldSettings,
  readEntryFields,
} from "@/components/entry-field-settings";
import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import {
  defaults,
  demandStep,
  DEMAND_STEP_OPTIONS,
  SETUP_NUMBER_RANGES,
  settingsSchema,
  isMemo,
  isMemoV3,
  isNeighborMemo,
  neighborDefaults,
  memoAnswerError,
  memoAnswerSeconds,
  memoDefaults,
  memoScoring,
  showsMemoHistory,
  parseMemoAnswerTime,
  MEMO_PARTICIPANTS,
  type DemandStep,
  type Settings,
  type Mode,
} from "../settings";
import {
  label,
  displayChoices,
  memoRules,
  type Key,
  type Lang,
} from "../locale";
import { PayoffMatrix, PayoffRules } from "./rules";
import { useLanguage } from "./language";

const DEMO_PARTICIPANT_RANGE = [2, MAX_ROOM_PARTICIPANTS] as const;
const numberFields = Object.keys(
  SETUP_NUMBER_RANGES,
) as (keyof typeof SETUP_NUMBER_RANGES)[];

function NumberSetting({
  lang,
  name,
  bounds,
  value,
  onChange,
}: {
  lang: Lang;
  name: Key;
  bounds: readonly [number, number];
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const hintId = `${id}-range`;
  const errorId = `${id}-error`;
  const [showError, setShowError] = useState(false);
  const [min, max] = bounds;
  const field = label(lang, name);
  const lower = min.toLocaleString(lang);
  const upper = max.toLocaleString(lang);
  let error = "";
  if (showError) {
    if (Number.isNaN(value)) error = label(lang, "numberRequired");
    else if (!Number.isInteger(value)) error = label(lang, "numberInteger");
    else if (value < min)
      error = label(lang, "numberTooSmall").replace("{limit}", lower);
    else if (value > max)
      error = label(lang, "numberTooLarge").replace("{limit}", upper);
    error = error.replace("{field}", field);
  }

  return (
    <div className="field">
      <label htmlFor={id}>{field}</label>
      <input
        id={id}
        name={name}
        type="number"
        required
        min={min}
        max={max}
        value={Number.isNaN(value) ? "" : value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        onBlur={() => setShowError(true)}
        onInvalid={() => setShowError(true)}
        onChange={(event) => {
          setShowError(false);
          onChange(event.currentTarget.valueAsNumber);
        }}
      />
      <span id={hintId} className="field-help">
        {label(lang, "inputRange")}
        {lower}–{upper}
      </span>
      {error && (
        <p id={errorId} className="error-message ev-input-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function MemoAnswerSetting({
  lang,
  value,
  onChange,
}: {
  lang: Lang;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const [showError, setShowError] = useState(false);
  const [badInput, setBadInput] = useState(false);
  const issue = badInput
    ? "memoAnswerNumber"
    : parseMemoAnswerTime(value).error;

  return (
    <div className="field">
      <label htmlFor={id}>{label(lang, "memoAnswerTime")}</label>
      <input
        id={id}
        name="memoAnswerSeconds"
        type="number"
        inputMode="decimal"
        step="any"
        required
        value={value}
        aria-invalid={Boolean(showError && issue)}
        aria-describedby={showError && issue ? errorId : undefined}
        onChange={(event) => {
          const field = event.currentTarget;
          const nextIssue = field.validity.badInput
            ? "memoAnswerNumber"
            : parseMemoAnswerTime(field.value).error;
          field.setCustomValidity(nextIssue ? label(lang, nextIssue) : "");
          setShowError(false);
          setBadInput(field.validity.badInput);
          onChange(field.value);
        }}
        onInvalid={(event) => {
          event.preventDefault();
          setBadInput(event.currentTarget.validity.badInput);
          setShowError(true);
          event.currentTarget.focus();
        }}
      />
      {showError && issue && (
        <p id={errorId} className="error-message ev-input-error" role="alert">
          {label(lang, issue)}
        </p>
      )}
    </div>
  );
}

export function useSetupDraft() {
  const preset = useSeriesPreset("evolution");
  const [s, set] = useState<Settings>(() =>
      preset === "memo"
        ? memoDefaults()
        : preset === "neighbors"
          ? neighborDefaults()
          : defaults(preset ?? "coordination"),
    ),
    [title, setTitle] = useState(""),
    [n, setN] = useState(6);
  const parsed = settingsSchema.safeParse(s);
  const validDemo =
    parsed.success &&
    Number.isInteger(n) &&
    n >= DEMO_PARTICIPANT_RANGE[0] &&
    n <= DEMO_PARTICIPANT_RANGE[1];
  return { s, set, title, setTitle, n, setN, parsed, validDemo };
}

export function EvolutionSetup({ ready }: { ready: boolean }) {
  const draft = useSetupDraft();
  return <SetupForm draft={draft} ready={ready} />;
}

export function SetupForm({
  draft,
  ready = true,
  onDemo,
}: {
  draft: ReturnType<typeof useSetupDraft>;
  ready?: boolean;
  onDemo?: (title: string, s: Settings, n: number) => void;
}) {
  const sequence = useDemoStep();
  const hydrated = useFormReady();
  const series = useSeriesStep();
  const lang = useLanguage(),
    t = (k: Key) => label(lang, k),
    router = useRouter();
  const { s, set, title, setTitle, n, setN, parsed } = draft;
  const [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const demandStepId = useId();
  const neighbors = isNeighborMemo(s);
  const defaultRoomTitle = series?.name ?? t(neighbors ? "h5Title" : "title");
  const names = displayChoices(lang, s);
  const otherIssues = parsed.success
    ? []
    : parsed.error.issues.filter(
        (issue) =>
          issue.path[0] !== "memoAnswerSeconds" &&
          !numberFields.some((field) => issue.path[0] === field),
      );
  const problem =
    otherIssues.length === 0
      ? ""
      : t(
          otherIssues.some((i) =>
            ["names", "matrix"].includes(String(i.path[0])),
          )
            ? "badMatrix"
            : "invalid",
        );
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!parsed.success) return;
    const roomTitle = title.trim() || defaultRoomTitle;
    if (onDemo) {
      if (draft.validDemo || isMemo(parsed.data)) {
        const launch = () =>
          onDemo(
            roomTitle,
            parsed.data,
            isMemo(parsed.data) ? MEMO_PARTICIPANTS : n,
          );
        if (sequence) sequence.prepare({ launch });
        else launch();
      }
      return;
    }
    setBusy(true);
    setError("");
    try {
      const options = {
        entryFields: readEntryFields(new FormData(e.currentTarget)),
        title: roomTitle,
        password,
        settings: isMemoV3(s) ? s : parsed.data,
      };
      if (series) {
        setBusy(false);
        return series.save(options);
      }
      const { code } = await api<{ code: string }>(
        "/api/evolution/rooms",
        options,
      );
      router.push(teacherRoomHref(code));
    } catch (e) {
      const issue = e instanceof ApiError && memoAnswerError(e.code);
      setError(issue ? t(issue) : errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <form
      inert={!hydrated}
      lang={lang}
      className="emh-create ev ev-setup"
      onSubmit={create}
    >
      <div className="ev-heading">
        <h1>{t("title")}</h1>
      </div>
      <label className="field">
        {t("name")}
        <input
          value={title}
          placeholder={defaultRoomTitle}
          maxLength={60}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="field">
        {t("mode")}
        <select
          name="game"
          value={neighbors ? "neighbors" : isMemo(s) ? "memo" : s.mode}
          onChange={(e) => {
            const game = e.target.value;
            series?.setPreset(game);
            if (game === "memo" || game === "neighbors") {
              set(game === "memo" ? memoDefaults() : neighborDefaults());
              return;
            }
            const next = defaults(game as Mode);
            if (isMemo(s)) {
              set(next);
              return;
            }
            set({
              ...next,
              groups: s.groups,
              seconds: s.seconds,
              rounds: s.rounds,
              feedbackSeconds: s.feedbackSeconds,
            });
          }}
        >
          <option value="coordination">{t("coordination")}</option>
          <option value="memo">{t("memo")}</option>
          <option value="neighbors">{t("h5Title")}</option>
          <option value="demand">{t("demand")}</option>
        </select>
      </label>
      {isMemo(s) ? (
        <>
          <p>{t(neighbors ? "h5Settings" : "memoSettings")}</p>
          {neighbors && <p>{t("h5Pending")}</p>}
          <div className="ev-fields">
            {!neighbors && (
              <label className="field">
                {t("memoOrder")}
                <select
                  value={s.memoOrder}
                  onChange={(e) =>
                    set({
                      ...memoDefaults(
                        e.target.value === "large-first"
                          ? "large-first"
                          : "small-first",
                        s.memoCounterbalance,
                      ),
                      memoAnswerSeconds: s.memoAnswerSeconds,
                      memoScoring: s.memoScoring,
                      memoShowHistory: s.memoShowHistory,
                    })
                  }
                >
                  <option value="small-first">10 → 30 → 150</option>
                  <option value="large-first">150 → 30 → 10</option>
                </select>
              </label>
            )}
            <label className="field">
              {t("memoInitial")}
              <select
                value={s.memoCounterbalance}
                onChange={(e) => {
                  const initial = e.target.value === "hare" ? "hare" : "deer";
                  set({ ...s, memoCounterbalance: initial });
                }}
              >
                <option value="deer">
                  {neighbors ? names[0] : t("memoDeer")}
                </option>
                <option value="hare">
                  {neighbors ? names[1] : t("memoHare")}
                </option>
              </select>
            </label>
            {isMemoV3(s) && (
              <MemoAnswerSetting
                lang={lang}
                value={memoAnswerSeconds(s)}
                onChange={(value) => set({ ...s, memoAnswerSeconds: value })}
              />
            )}
            {isMemoV3(s) && (
              <>
                <label className="field">
                  {t("memoScoring")}
                  <select
                    name="memoScoring"
                    value={memoScoring(s)}
                    onChange={(e) =>
                      set({
                        ...s,
                        memoScoring:
                          e.target.value === "random-pair"
                            ? "random-pair"
                            : "group-average",
                      })
                    }
                  >
                    <option value="group-average">{t("memoAverage")}</option>
                    <option value="random-pair">{t("memoPair")}</option>
                  </select>
                </label>
                <label className="field">
                  {t("memoHistory")}
                  <select
                    name="memoShowHistory"
                    value={showsMemoHistory(s) ? "show" : "hide"}
                    onChange={(e) =>
                      set({ ...s, memoShowHistory: e.target.value === "show" })
                    }
                  >
                    <option value="hide">{t("memoHistoryOff")}</option>
                    <option value="show">{t("memoHistoryOn")}</option>
                  </select>
                </label>
              </>
            )}
          </div>
          {onDemo && (
            <>
              <p>{memoRules(lang, s)}</p>
              <p>{t(neighbors ? "h5Revision" : "memoRevisionRule")}</p>
            </>
          )}
        </>
      ) : (
        <>
          <div className="ev-fields">
            {numberFields.map((key) => (
              <NumberSetting
                key={key}
                lang={lang}
                name={key}
                value={s[key]}
                bounds={SETUP_NUMBER_RANGES[key]}
                onChange={(value) => set({ ...s, [key]: value })}
              />
            ))}
          </div>
          {s.mode === "coordination" ? (
            <>
              <fieldset>
                <legend>{t("names")}</legend>
                <div className="ev-fields">
                  {names.map((x, i) => (
                    <label key={i} className="field">
                      {t("choose")} {i + 1}
                      <input
                        value={x}
                        maxLength={16}
                        required
                        onChange={(e) => {
                          const updated = [...names] as typeof s.names;
                          updated[i] = e.target.value;
                          set({ ...s, names: updated });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
              <PayoffMatrix
                s={s}
                lang={lang}
                onPayoffChange={(row, column, position, value) => {
                  const matrix = structuredClone(s.matrix);
                  matrix[row][column][position] = value;
                  set({ ...s, matrix });
                }}
              />
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor={demandStepId}>{t("demandStep")}</label>
                <select
                  id={demandStepId}
                  value={demandStep(s)}
                  onChange={(e) =>
                    set({ ...s, demandStep: e.target.value as DemandStep })
                  }
                >
                  {DEMAND_STEP_OPTIONS.map((step) => (
                    <option key={step} value={step}>
                      {step}
                    </option>
                  ))}
                </select>
              </div>
              <PayoffRules s={s} lang={lang} />
            </>
          )}
        </>
      )}
      {problem && (
        <p className="error-message" role="alert">
          {problem}
        </p>
      )}
      {onDemo
        ? !isMemo(s) && (
            <NumberSetting
              lang={lang}
              name="demoSize"
              value={n}
              bounds={DEMO_PARTICIPANT_RANGE}
              onChange={setN}
            />
          )
        : !series && (
            <label className="field">
              {t("password")}
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
      {!series && !onDemo && <EntryFieldSettings />}
      {(!ready || error) && (
        <p className="error-message" role="alert">
          {error || t("unavailable")}
        </p>
      )}
      <button
        disabled={!hydrated || busy || !ready || !!problem}
        className="button primary full"
      >
        {sequence && !sequence.playing
          ? sequence.label
          : (series?.label ?? t(onDemo ? "demoCreate" : "create"))}
      </button>
    </form>
  );
}
