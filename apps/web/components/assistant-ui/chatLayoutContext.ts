"use client";

import { createContext, useContext } from "react";

/**
 * Lets content inside the desktop Chat card (e.g. a wide markdown table)
 * ask for more room: widen the docked Chat column, or — once it's already
 * wide — take Chat fullscreen. `null` where Chat can't grow (mobile sheet,
 * already fullscreen).
 */
export type ChatWiden = { action: "widen" | "fullscreen"; widen: () => void };

export const ChatWidenContext = createContext<ChatWiden | null>(null);

export const useChatWiden = () => useContext(ChatWidenContext);
