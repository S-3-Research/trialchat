"use client";

import { AssistantPanel } from "@/components/AssistantPanel";

export default function ChatPage() {
  // Phones (`chat-compact`): Trials and Chat run edge to edge; tablets and desktop keep the page gutters and card panes.
  return (
    <div className="flex-1 min-h-0 flex flex-col page-container pt-2 pb-4 md:pb-6 chat-compact:p-0">
      <AssistantPanel />
    </div>
  );
}
