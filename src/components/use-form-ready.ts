"use client";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const ready = () => true;
const waiting = () => false;

// Block a native form submission before React has attached its submit handler.
export function useFormReady() {
  return useSyncExternalStore(subscribe, ready, waiting);
}
