"use client";

import { AssistantPanel } from "@/components/AssistantPanel";

export default function ChatPage() {
  // Phones/tablets: Trials and Chat run edge to edge (no card frame); desktop keeps the page gutters.
  return (
    <div className="flex-1 min-h-0 flex flex-col lg:page-container lg:pt-2 lg:pb-6">
      <AssistantPanel />
    </div>
  );
}
