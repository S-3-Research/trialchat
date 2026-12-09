import TestModeSync from "@/components/TestModeSync";
import { SelectionExplain } from "@/components/assistant-ui/SelectionExplain";
import UtRecorderGate from "@/components/user-testing/UtRecorderGate";

export default function TrialChatLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <TestModeSync />
      <SelectionExplain />
      <UtRecorderGate />
      {children}
    </>
  );
}
