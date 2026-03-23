"use client";

import { create } from "zustand";

type ChatState = {
  currentQuestion: string;
  streamedAnswer: string;
  sources: string[];
  isStreaming: boolean;
  error: string | null;
  start: (question: string) => void;
  appendToken: (token: string) => void;
  setSources: (sources: string[]) => void;
  finish: () => void;
  setError: (message: string) => void;
  reset: () => void;
};

const initialState = {
  currentQuestion: "",
  streamedAnswer: "",
  sources: [],
  isStreaming: false,
  error: null,
};

export const useChatStore = create<ChatState>((set) => ({
  ...initialState,
  start: (question) =>
    set({
      currentQuestion: question,
      streamedAnswer: "",
      sources: [],
      isStreaming: true,
      error: null,
    }),
  appendToken: (token) =>
    set((state) => ({
      streamedAnswer: state.streamedAnswer + token,
    })),
  setSources: (sources) => set({ sources }),
  finish: () => set({ isStreaming: false }),
  setError: (message) =>
    set({
      error: message,
      isStreaming: false,
    }),
  reset: () => set(initialState),
}));
