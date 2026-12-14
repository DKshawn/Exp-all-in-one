import { api, ApiError } from "./client";

const timeoutMs = 8000;

export async function timedRequest<T>(
  url: string,
  data: unknown,
  signal: AbortSignal,
) {
  if (
    typeof AbortSignal.any === "function" &&
    typeof AbortSignal.timeout === "function"
  )
    return api<T>(
      url,
      data,
      AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    );

  // Older mobile browsers still need to distinguish a deadline from
  // cancellation by a newer read or component unmount.
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, timeoutMs);
  signal.addEventListener("abort", abort);
  try {
    return await api<T>(url, data, request.signal);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export function temporary(error: unknown) {
  return (
    !(error instanceof ApiError) || error.status >= 500 || error.status === 408
  );
}

// Stagger a classroom's retries rather than sending them all at once.
export function retryDelay(failures: number) {
  return Math.min(1000 * 2 ** failures, 10000) + Math.random() * 500;
}

export function onRoomResume(wake: () => void) {
  const onVisible = () => {
    if (document.visibilityState === "visible") wake();
  };
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted) wake();
  };
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pageshow", onShow);
  return () => {
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pageshow", onShow);
  };
}
