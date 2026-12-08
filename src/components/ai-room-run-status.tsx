"use client";

import { AiRoomAdmission } from "./ai-room-admission";
import { useExperimentLanguage } from "./experiment-language";
import type { AiRun, AiSetup } from "@/lib/ai-console";

export function AiRoomRunStatus({
  code,
  config,
  run,
}: {
  code: string;
  config: AiSetup;
  run: AiRun;
}) {
  const language = useExperimentLanguage();
  return (
    <AiRoomAdmission
      code={code}
      config={config}
      language={language}
      status={run}
    />
  );
}
