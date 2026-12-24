"use client";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useCallback,
  useState,
  useEffect,
  useRef,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from "react";
import {
  StudentStore,
  studentChange,
  studentMessage,
  type StudentStatus,
} from "@/lib/student-recovery";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";

const Workspace = createContext<StudentStore | null>(null);
export function StudentWorkspace({
  session,
  children,
}: {
  session?: string;
  children: ReactNode;
}) {
  const [store] = useState(() => new StudentStore(session));
  return <Workspace.Provider value={store}>{children}</Workspace.Provider>;
}
export function useStudentStore() {
  const shared = useContext(Workspace);
  const [memory] = useState(() => new StudentStore());
  return shared ?? memory;
}

const Task = createContext({ bucket: "answer", task: "" });
export function StudentTask({
  bucket,
  task,
  children,
  done = false,
}: {
  bucket: string;
  task: string;
  children: ReactNode;
  done?: boolean;
}) {
  const store = useStudentStore();
  useEffect(() => {
    if (done || !store.draft(bucket, task)) store.discard(bucket);
  }, [store, bucket, task, done]);
  return (
    <Workspace.Provider value={store}>
      <Task.Provider value={{ bucket, task }}>{children}</Task.Provider>
    </Workspace.Provider>
  );
}
export function useStudentDraft<T>(
  field: string,
  initial: T,
  scope?: { bucket: string; task: string },
): [T, Dispatch<SetStateAction<T>>] {
  const store = useStudentStore();
  const active = useContext(Task);
  const { bucket, task } = scope ?? active;
  const get = () => store.draft(bucket, task);
  const saved = useSyncExternalStore(store.subscribe, get, () => undefined);
  const current = (fields?: Record<string, unknown>) =>
    fields && Object.hasOwn(fields, field) ? (fields[field] as T) : initial;
  return [
    current(saved),
    (action) => {
      const fields = get();
      const next =
        typeof action === "function"
          ? (action as (v: T) => T)(current(fields))
          : action;
      store.save(bucket, task, { ...fields, [field]: next });
    },
  ];
}

// Imperative student clients and React panels share the same transition rules.
export function useStudentSignals(name: string) {
  const store = useStudentStore();
  const lang = useExperimentLanguage();
  const language = useRef(lang);
  useLayoutEffect(() => {
    language.current = lang;
  }, [lang]);
  const el = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const report = useCallback(
    (now: StudentStatus, hidden = false) => {
      const slot = "status." + name;
      const before = store.read<StudentStatus>(slot);
      if (hidden && el.current) el.current.textContent = "";
      const queued = "queued." + name;
      const pending = store.read<ReturnType<typeof studentChange>>(queued);
      if (
        JSON.stringify(before) === JSON.stringify(now) &&
        (!pending || hidden)
      )
        return;
      store.write(slot, now);
      const change = studentChange(before, now);
      if (hidden) {
        if (
          change ||
          before?.task !== now.task ||
          !!now.starting !== !!before?.starting
        )
          store.write(queued, change);
        return;
      }
      if (pending) store.write(queued);
      const message = studentMessage(
        change ?? pending,
        translator(language.current),
      );
      if (!el.current) return;
      if (
        !message &&
        before?.task === now.task &&
        !!before?.starting === !!now.starting &&
        !!before?.submitted === !!now.submitted &&
        !!before?.waiting === !!now.waiting &&
        !!before?.paused === !!now.paused &&
        !!before?.withdrawn === !!now.withdrawn
      )
        return;
      clearTimeout(timer.current);
      el.current.textContent = message;
      if (message)
        timer.current = setTimeout(() => {
          if (el.current) el.current.textContent = "";
        }, 8000);
    },
    [store, name],
  );
  useEffect(() => {
    // React may replay effects while keeping the same live region mounted.
    if (el.current?.textContent)
      timer.current = setTimeout(() => {
        if (el.current) el.current.textContent = "";
      }, 8000);
    return () => clearTimeout(timer.current);
  }, []);
  return {
    report,
    notice: (
      <div
        ref={el}
        className="student-change"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      />
    ),
  };
}
export function StudentNotice({
  name,
  state,
  hidden = false,
}: {
  name: string;
  state: StudentStatus | null;
  hidden?: boolean;
}) {
  const { report, notice } = useStudentSignals(name);
  useEffect(() => {
    if (state) report(state, hidden);
  }, [state, report, hidden]);
  return state && !hidden ? notice : null;
}
