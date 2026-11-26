"use client";

import { AssistantPanel } from "@/components/AssistantPanel";

export default function ChatPage() {
  return (
    <div className="flex-1 min-h-0 flex flex-col page-container pt-2 pb-4 md:pb-6 chat-compact:pt-0">
      <AssistantPanel />
    </div>
  );
}
