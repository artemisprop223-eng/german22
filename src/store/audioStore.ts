"use client";

import { create } from "zustand";

import type { Sentence } from "@/db/schema";

export type AudioSentence = Pick<
  Sentence,
  "id" | "sequenceOrder" | "originalText" | "translatedText" | "audioFilePath"
>;

type AudioStore = {
  sentences: AudioSentence[];
  currentIndex: number;
  isPlaying: boolean;
  setSentences: (sentences: AudioSentence[]) => void;
  play: () => void;
  pause: () => void;
  next: () => void;
  prev: () => void;
  setCurrentIndex: (index: number) => void;
};

function clampIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }

  return Math.min(Math.max(index, 0), length - 1);
}

export const useAudioStore = create<AudioStore>()((set, get) => ({
  sentences: [],
  currentIndex: 0,
  isPlaying: false,
  setSentences: (sentences) =>
    set(() => ({
      sentences,
      currentIndex: 0,
      isPlaying: false,
    })),
  play: () =>
    set((state) => ({
      isPlaying: state.sentences.length > 0,
    })),
  pause: () =>
    set(() => ({
      isPlaying: false,
    })),
  next: () => {
    const { currentIndex, sentences } = get();

    if (sentences.length === 0) {
      set(() => ({
        currentIndex: 0,
        isPlaying: false,
      }));
      return;
    }

    const nextIndex = currentIndex + 1;

    if (nextIndex >= sentences.length) {
      set(() => ({
        currentIndex: sentences.length - 1,
        isPlaying: false,
      }));
      return;
    }

    set(() => ({
      currentIndex: nextIndex,
    }));
  },
  prev: () => {
    const { currentIndex, sentences } = get();

    if (sentences.length === 0) {
      set(() => ({
        currentIndex: 0,
        isPlaying: false,
      }));
      return;
    }

    set(() => ({
      currentIndex: clampIndex(currentIndex - 1, sentences.length),
    }));
  },
  setCurrentIndex: (index) => {
    const { sentences } = get();

    if (sentences.length === 0) {
      set(() => ({
        currentIndex: 0,
        isPlaying: false,
      }));
      return;
    }

    set(() => ({
      currentIndex: clampIndex(index, sentences.length),
    }));
  },
}));
