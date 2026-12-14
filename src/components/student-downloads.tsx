import { roomApiHref } from "@/lib/room-session";
import { ExperimentText } from "./experiment-language";

export function StudentDownloads({
  code,
  individual = false,
}: {
  code: string;
  individual?: boolean;
}) {
  const url = roomApiHref(code, "teacher", "/students");
  return (
    <>
      <a
        className="button secondary small-button"
        download
        href={url + "&kind=attendance"}
      >
        <ExperimentText ja="出席表 CSV" zh="出席表 CSV" en="Attendance CSV" />
      </a>
      {individual && (
        <a
          className="button secondary small-button"
          download
          href={url + "&kind=results"}
        >
          <ExperimentText
            ja="個人別結果 CSV"
            zh="个人结果 CSV"
            en="Individual results CSV"
          />
        </a>
      )}
    </>
  );
}
