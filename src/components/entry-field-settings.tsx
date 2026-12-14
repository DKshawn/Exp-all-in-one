"use client";

import { useState } from "react";
import { DEFAULT_ENTRY_FIELDS, type EntryFields } from "@/lib/entry-fields";
import { translator } from "@/lib/ui-language";
import { useExperimentLanguage } from "./experiment-language";

export function readEntryFields(data: FormData): EntryFields {
  return {
    nickname: data.has("entry-nickname"),
    studentId: data.has("entry-studentId"),
    pin: data.has("entry-pin"),
  };
}

export function EntryFieldSettings({
  judgment = false,
}: {
  judgment?: boolean;
}) {
  const t = translator(useExperimentLanguage());
  const [fields, setFields] = useState(DEFAULT_ENTRY_FIELDS);
  const labels = {
    nickname: t("ニックネーム", "昵称", "Nickname"),
    studentId: judgment
      ? t("学生証番号", "学生证号", "Student ID")
      : t("学籍番号", "学号", "Student ID"),
    pin: t("再入室用の暗証番号", "重入 PIN", "Reentry PIN"),
  };
  return (
    <fieldset className="entry-settings">
      <legend>
        {t("学生の入室項目", "学生入室信息", "Student entry fields")}
      </legend>
      <div>
        {(Object.keys(labels) as (keyof EntryFields)[]).map((key) => {
          const locked =
            (key === "studentId" && !fields.pin) ||
            (key === "pin" && !fields.studentId);
          return (
            <label
              key={key}
              title={
                locked
                  ? t(
                      `${labels.studentId}か暗証番号のどちらかが必要です。`,
                      "学号和 PIN 至少开启一项。",
                      "Keep the student ID or PIN enabled.",
                    )
                  : undefined
              }
            >
              <input
                type="checkbox"
                name={`entry-${key}`}
                checked={fields[key]}
                aria-disabled={locked}
                onChange={(event) => {
                  const next = { ...fields, [key]: event.target.checked };
                  if (next.studentId || next.pin) setFields(next);
                }}
              />
              {labels[key]}
            </label>
          );
        })}
      </div>
      {!fields.studentId && !fields.nickname ? (
        <p>
          {t(
            "再入室には初回のブラウザと暗証番号が必要です。",
            "重入需要原浏览器和 PIN。",
            "Rejoin with the original browser and PIN.",
          )}
        </p>
      ) : !fields.pin ? (
        <p>
          {t(
            `${labels.studentId}を知っている人は本人の席に再入室できます。`,
            "知道学号的人可以进入该学生的席位。",
            "Anyone who knows the student ID can rejoin that seat.",
          )}
        </p>
      ) : !fields.studentId ? (
        <p>
          {t(
            "再入室には同じニックネームと暗証番号を使います。",
            "重入需使用原昵称和 PIN。",
            "Rejoin with the same nickname and PIN.",
          )}
        </p>
      ) : null}
    </fieldset>
  );
}
