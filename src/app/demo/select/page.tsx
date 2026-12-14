import { requireTeacherPage } from "@/lib/server/teacher-page-access";
import { Header } from "@/components/shell";
import { ExperimentPicker } from "@/components/experiment-picker";
import { ExperimentText } from "@/components/experiment-language";

export default async function DemoSelectionPage() {
  await requireTeacherPage("/demo/select");
  return (
    <>
      <Header demoLabel="DEMOモード" />
      <main className="teacher-hub-main">
        <ExperimentPicker mode="demo">
          <h1>
            <ExperimentText
              ja="デモする実験を選ぶ"
              zh="选择演示实验"
              en="Choose a demo"
            />
          </h1>
        </ExperimentPicker>
      </main>
    </>
  );
}
