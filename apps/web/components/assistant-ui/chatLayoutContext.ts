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

/**
 * Moves the user into the Chat composer beside Trials (desktop "dual"),
 * optionally seeding it with `prefill` when it's empty. Lets the trial
 * details sheet hand off to the one visible composer instead of showing a
 * second ask box. `null` where Chat isn't docked beside Trials.
 */
export type FocusChatComposer = (prefill?: string) => void;

export const ChatComposerFocusContext = createContext<FocusChatComposer | null>(null);

export const useChatComposerFocus = () => useContext(ChatComposerFocusContext);
