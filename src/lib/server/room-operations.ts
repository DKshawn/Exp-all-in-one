import type { z } from "zod";
import { AuctionService } from "@/experiments/double-auction/server/service";
import { EmhService } from "@/experiments/emh/server/service";
import { JudgmentService } from "@/experiments/judgment/server/service";
import { EvolutionService } from "@/experiments/evolution/server/service";
import { MatchingService } from "@/experiments/matching/server/service";
import { PggService } from "@/experiments/pgg/server/service";
import { createRoomSchema } from "@/experiments/double-auction/server/validation";
import { createSchema as emh } from "@/experiments/emh/server/validation";
import { createSchema as judgment } from "@/experiments/judgment/server/validation";
import { schema as evolution } from "@/experiments/evolution/server/room-settings";
import { schema as matching } from "@/experiments/matching/server/room-settings";
import {
  create as pgg,
  roomConfig as pggConfig,
} from "@/experiments/pgg/server/room-settings";
import type { EntryFields } from "../entry-fields";
import type { SeriesChoice } from "../experiment-series";
import type { Database } from "./database";
import type { Experiment } from "./experiment-registry";
import { AuctionError } from "./errors";

type Room = { code: string; experiment: Experiment };
export type Credentials = { studentId: string; nickname?: string; pin: string };
export type Session = { code: string; token: string };

export async function createStep(
  db: Database,
  choice: SeriesChoice,
  password: string,
  entryFields: EntryFields,
  key: string,
) {
  const input = { ...choice.options, password, entryFields };
  function validate<T>(schema: z.ZodType<T>) {
    const parsed = schema.safeParse(input);
    if (!parsed.success)
      throw new AuctionError("実験の設定を確認してください。");
    return parsed.data;
  }
  switch (choice.experiment) {
    case "institutions": {
      const d = validate(createRoomSchema);
      const login = await new AuctionService(db).create(
        d.config,
        password,
        key,
        d.generator,
        entryFields,
      );
      return { ...login, title: d.config.title };
    }
    case "emh": {
      const d = validate(emh);
      const login = await new EmhService(db).create(
        d.title,
        password,
        key,
        d.settings,
        d.experiment,
        entryFields,
      );
      return { ...login, title: d.title };
    }
    case "evolution": {
      const d = validate(evolution);
      const login = await new EvolutionService(db).create(
        d.title,
        password,
        key,
        d.settings,
        entryFields,
      );
      return { ...login, title: d.title };
    }
    case "judgment": {
      const d = validate(judgment);
      const login = await new JudgmentService(db).create({
        ...d,
        accessKey: key,
      });
      return { ...login, title: d.title };
    }
    case "matching": {
      const { entryFields: fields, ...d } = validate(matching);
      if (d.variant === "robot" && d.regularityExtension)
        throw new AuctionError("KP正則性の追加は単独実験でのみ利用できます。");
      const login = await new MatchingService(db).create(
        d.variant === "robot"
          ? d
          : { ...d, treatment: "all", protocol: "three-round" },
        key,
        fields,
      );
      return { ...login, title: d.title };
    }
    case "pgg": {
      const d = validate(pgg);
      if (d.mode === "demo") throw new AuctionError("デモは選択できません。");
      const login = await new PggService(db).create(
        d.title,
        password,
        d.mode,
        pggConfig(d.config),
        entryFields,
      );
      return { ...login, title: d.title };
    }
  }
}

export function joinRoom(
  db: Database,
  { code, experiment }: Room,
  { studentId, nickname, pin }: Credentials,
  entryFields: EntryFields,
  currentToken?: string,
) {
  const reentryOnly = entryFields.nickname && nickname === undefined;
  const student = {
    role: "student" as const,
    nickname: studentId,
    displayNickname: nickname,
    pin,
    reentryOnly,
  };
  switch (experiment) {
    case "matching":
      return new MatchingService(db).join(
        code,
        studentId,
        pin,
        nickname,
        reentryOnly,
      );
    case "pgg":
      return new PggService(db).join(code, {
        studentId,
        nickname: nickname ?? "",
        pin,
        reentryOnly,
      });
    case "evolution":
      return new EvolutionService(db).login(code, student);
    case "emh":
      return new EmhService(db).login(code, student);
    case "judgment":
      return new JudgmentService(db).login(code, {
        role: "student",
        studentId,
        entryFields,
        reentryOnly,
        displayNickname: nickname,
        pin,
      });
    case "institutions":
      return new AuctionService(db).join(
        code,
        studentId,
        pin,
        currentToken,
        nickname,
        reentryOnly,
      );
  }
}

export function recoverRoom(
  db: Database,
  { code, experiment }: Room,
  password: string,
) {
  const login = { role: "teacher" as const, password };
  switch (experiment) {
    case "matching":
      return new MatchingService(db).recover(code, password);
    case "pgg":
      return new PggService(db).recover(code, password);
    case "evolution":
      return new EvolutionService(db).login(code, login);
    case "emh":
      return new EmhService(db).login(code, login);
    case "judgment":
      return new JudgmentService(db).login(code, login);
    case "institutions":
      return new AuctionService(db).recoverTeacher(code, password);
  }
}

export function removeRoom(
  db: Database,
  { code, experiment }: Room,
  key: string,
) {
  switch (experiment) {
    case "matching":
      return new MatchingService(db).remove(code, key);
    case "pgg":
      return new PggService(db).remove(code, key);
    case "evolution":
      return new EvolutionService(db).deleteRoom(code, key);
    case "emh":
      return new EmhService(db).deleteRoom(code, key);
    case "judgment":
      return new JudgmentService(db).deleteRoom(code, key);
    case "institutions":
      return new AuctionService(db).deleteRoom(code, key);
  }
}
