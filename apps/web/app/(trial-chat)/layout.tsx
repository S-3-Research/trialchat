import TestModeSync from "@/components/TestModeSync";
import { SelectionExplain } from "@/components/assistant-ui/SelectionExplain";

export default function TrialChatLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <TestModeSync />
      <SelectionExplain />
      {children}
    </>
  );
}
