import {
  integratedProtocol,
  integratedSizes,
  professorProtocol,
  seniorConfig,
  seniorProtocol,
  type Protocol,
} from "./protocol";

export const professorDemoConfig = {
  size: 30,
  rounds: 24,
  arms: "ABC",
  window: 6,
  single: true,
  conditional: true,
} as const;

export type DemoSelection = { protocol: Protocol; size: number };

export function demoSelection(preset: unknown, size: unknown): DemoSelection {
  if (preset === integratedProtocol)
    return {
      protocol: preset,
      size:
        integratedSizes.find((n) => String(n) === size) ?? integratedSizes[0],
    };
  if (preset === seniorProtocol)
    return { protocol: preset, size: seniorConfig.size };
  return { protocol: professorProtocol, size: professorDemoConfig.size };
}

export function demoHref({ protocol, size }: DemoSelection, play = false) {
  const query = new URLSearchParams({ preset: protocol });
  if (protocol === integratedProtocol) query.set("size", String(size));
  if (play) query.set("step", "play");
  return `/pgg/demo?${query}`;
}

export function demoSessionKey({ protocol, size }: DemoSelection) {
  if (protocol === integratedProtocol) return `pgg:demo:integrated:${size}`;
  if (protocol === seniorProtocol) return `pgg:demo:${seniorProtocol}`;
  return "pgg:demo";
}
