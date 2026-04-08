"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { generateQuickAudio } from "@/actions/audio-actions";
import { saveCustomFlashcard } from "@/actions/flashcard-actions";
import { PlaybackHighlightedText } from "@/components/PlaybackHighlightedText";
import type { Sentence } from "@/db/schema";
import { useCachedPhraseAnalysis } from "@/hooks/useCachedPhraseAnalysis";
import { getLocalMediaKind } from "@/lib/local-media";
import { getApproximateWordIndexForTiming } from "@/lib/playback-highlighting";

type LocalFileReaderProps = {
  documentId: string;
  localFilePath: string;
  title: string;
  sentences: Array<
    Pick<
      Sentence,
      | "id"
      | "sequenceOrder"
      | "originalText"
      | "translatedText"
      | "startTime"
      | "duration"
    >
  >;
};

type SelectedPhraseState = {
  phrase: string;
  contextSentence: string;
  sentenceIndex: number;
  ghostAnchorTop: number;
  ghostAnchorLeft: number;
  ghostAnchorMode: "left" | "center" | "right";
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function normalizeSelectedText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function findSentenceElement(node: Node | null): HTMLElement | null {
  if (!node) {
    return null;
  }

  const startingElement = node instanceof HTMLElement ? node : node.parentElement;

  return startingElement?.closest<HTMLElement>("[data-sentence-index]") ?? null;
}

function clampGhostAnchorLeft(value: number, containerWidth: number): number {
  const margin = 84;
  const max = Math.max(margin, containerWidth - margin);

  return Math.min(Math.max(value, margin), max);
}

function getGhostAnchorPlacement({
  selectionLeft,
  selectionWidth,
  containerWidth,
  scrollLeft,
}: {
  selectionLeft: number;
  selectionWidth: number;
  containerWidth: number;
  scrollLeft: number;
}): { left: number; mode: "left" | "center" | "right" } {
  const edgeThreshold = 220;
  const margin = 28;
  const rawLeft = selectionLeft + scrollLeft;
  const rawRight = rawLeft + selectionWidth;
  const containerRight = scrollLeft + containerWidth;

  if (selectionLeft < edgeThreshold) {
    return {
      left: Math.max(rawLeft, scrollLeft + margin),
      mode: "left",
    };
  }

  if (containerRight - rawRight < edgeThreshold) {
    return {
      left: Math.min(rawRight, containerRight - margin),
      mode: "right",
    };
  }

  return {
    left: clampGhostAnchorLeft(
      selectionLeft + selectionWidth / 2,
      containerWidth,
    ) + scrollLeft,
    mode: "center",
  };
}

function isSentenceActive(
  currentTime: number,
  sentence: LocalFileReaderProps["sentences"][number],
): boolean {
  if (sentence.startTime === null || sentence.duration === null) {
    return false;
  }

  return (
    currentTime >= sentence.startTime &&
    currentTime < sentence.startTime + Math.max(sentence.duration, 0.4)
  );
}

export function LocalFileReader({
  documentId,
  localFilePath,
  title,
  sentences,
}: LocalFileReaderProps) {
  const mediaKind = getLocalMediaKind(localFilePath);
  const transcriptContainerRef = useRef<HTMLDivElement>(null);
  const sentenceRefs = useRef<Array<HTMLElement | null>>([]);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const selectionDebounceTimeoutRef = useRef<number | null>(null);

  const [activeSentenceIndex, setActiveSentenceIndex] = useState(0);
  const [currentPlaybackTime, setCurrentPlaybackTime] = useState(0);
  const [isMediaPlaying, setIsMediaPlaying] = useState(false);
  const [isTopNavCollapsed, setIsTopNavCollapsed] = useState(false);
  const [selectedPhrase, setSelectedPhrase] = useState<SelectedPhraseState | null>(
    null,
  );
  const [isGhostTranslationVisible, setIsGhostTranslationVisible] = useState(false);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [isSavingCustomFlashcard, setIsSavingCustomFlashcard] = useState(false);
  const [savingSentenceId, setSavingSentenceId] = useState<string | null>(null);
  const [savedSentenceId, setSavedSentenceId] = useState<string | null>(null);
  const [sentenceSaveMessage, setSentenceSaveMessage] = useState<string | null>(null);
  const [sentenceSaveError, setSentenceSaveError] = useState<string | null>(null);
  const [playingSnippetLanguage, setPlayingSnippetLanguage] = useState<
    "en" | "de" | null
  >(null);
  const {
    analysisError,
    analysisResult,
    clearAnalysis,
    isAnalyzing,
    prepareSelection,
  } = useCachedPhraseAnalysis(selectedPhrase);

  useEffect(() => {
    function syncTopNavState(event: Event) {
      const customEvent = event as CustomEvent<{ collapsed?: boolean }>;

      if (typeof customEvent.detail?.collapsed !== "boolean") {
        return;
      }

      setIsTopNavCollapsed(customEvent.detail.collapsed);
    }

    window.addEventListener(
      "lumina:top-nav-visibility",
      syncTopNavState as EventListener,
    );

    return () => {
      window.removeEventListener(
        "lumina:top-nav-visibility",
        syncTopNavState as EventListener,
      );
    };
  }, []);

  const selectedSentence = useMemo(() => {
    if (!selectedPhrase) {
      return null;
    }

    return sentences[selectedPhrase.sentenceIndex] ?? null;
  }, [selectedPhrase, sentences]);

  const activeSentenceWordIndex = useMemo(() => {
    const activeSentence = sentences[activeSentenceIndex];

    if (!activeSentence) {
      return null;
    }

    return getApproximateWordIndexForTiming(
      activeSentence.originalText,
      currentPlaybackTime,
      activeSentence.startTime,
      activeSentence.duration,
    );
  }, [activeSentenceIndex, currentPlaybackTime, sentences]);

  const ghostTranslationText = analysisResult?.directTranslation ?? null;

  function handleToggleTopNavigation(): void {
    const nextCollapsedState = !isTopNavCollapsed;

    setIsTopNavCollapsed(nextCollapsedState);
    window.dispatchEvent(
      new CustomEvent("lumina:top-nav-visibility", {
        detail: {
          collapsed: nextCollapsedState,
        },
      }),
    );
  }

  function activateWholeSentenceSelection(
    sentenceIndex: number,
    sentenceElement: HTMLElement,
  ) {
    const selectionContainer = transcriptContainerRef.current;

    if (!selectionContainer) {
      return;
    }

    const sentenceText = normalizeSelectedText(
      sentenceElement.dataset.contextText ??
        sentences[sentenceIndex]?.originalText ??
        "",
    );

    if (!sentenceText) {
      return;
    }

    const sentenceRect = sentenceElement.getBoundingClientRect();
    const containerRect = selectionContainer.getBoundingClientRect();
    const ghostAnchorPlacement = getGhostAnchorPlacement({
      selectionLeft:
        sentenceRect.left - containerRect.left + selectionContainer.scrollLeft,
      selectionWidth: sentenceRect.width,
      containerWidth: selectionContainer.clientWidth,
      scrollLeft: 0,
    });

    window.getSelection()?.removeAllRanges();
    prepareSelection(sentenceText, sentenceText);
    setSidebarError(null);
    setIsGhostTranslationVisible(true);
    setSelectedPhrase({
      phrase: sentenceText,
      contextSentence: sentenceText,
      sentenceIndex,
      ghostAnchorTop: Math.max(
        sentenceRect.top - containerRect.top + selectionContainer.scrollTop - 18,
        44,
      ),
      ghostAnchorLeft: ghostAnchorPlacement.left,
      ghostAnchorMode: ghostAnchorPlacement.mode,
    });
  }

  const syncActiveSentenceForTime = useEffectEvent((currentTime: number) => {
    setCurrentPlaybackTime((previousTime) =>
      Math.abs(previousTime - currentTime) >= 0.08 ? currentTime : previousTime,
    );
    const nextActiveIndex = sentences.findIndex((sentence) =>
      isSentenceActive(currentTime, sentence),
    );

    if (nextActiveIndex >= 0) {
      setActiveSentenceIndex((currentIndex) =>
        currentIndex === nextActiveIndex ? currentIndex : nextActiveIndex,
      );
    }
  });

  const finalizeSelection = useEffectEvent((selectionContainer: HTMLDivElement) => {
    const selection = window.getSelection();

    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setIsGhostTranslationVisible(false);
      return;
    }

    const selectedText = normalizeSelectedText(selection.toString());

    if (!selectedText) {
      setIsGhostTranslationVisible(false);
      return;
    }

    const range = selection.getRangeAt(0);

    if (!selectionContainer.contains(range.commonAncestorContainer)) {
      setIsGhostTranslationVisible(false);
      return;
    }

    const sentenceElement =
      findSentenceElement(selection.anchorNode) ??
      findSentenceElement(selection.focusNode) ??
      findSentenceElement(range.commonAncestorContainer);

    const sentenceIndex = Number(sentenceElement?.dataset.sentenceIndex ?? "-1");

    if (
      Number.isNaN(sentenceIndex) ||
      sentenceIndex < 0 ||
      sentenceIndex >= sentences.length
    ) {
      return;
    }

    const contextSentence = normalizeSelectedText(
      sentenceElement?.dataset.contextText ??
        sentences[sentenceIndex]?.originalText ??
        sentenceElement?.textContent ??
        "",
    );

    if (!contextSentence) {
      return;
    }

    const selectionRect = selection.getRangeAt(0).getBoundingClientRect();
    const containerRect = selectionContainer.getBoundingClientRect();
    const ghostAnchorPlacement = getGhostAnchorPlacement({
      selectionLeft:
        selectionRect.left - containerRect.left + selectionContainer.scrollLeft,
      selectionWidth: selectionRect.width,
      containerWidth: selectionContainer.clientWidth,
      scrollLeft: 0,
    });

    prepareSelection(selectedText, contextSentence);
    setSidebarError(null);
    setIsGhostTranslationVisible(true);
    setSelectedPhrase({
      phrase: selectedText,
      contextSentence,
      sentenceIndex,
      ghostAnchorTop: Math.max(
        selectionRect.top - containerRect.top + selectionContainer.scrollTop - 16,
        44,
      ),
      ghostAnchorLeft: ghostAnchorPlacement.left,
      ghostAnchorMode: ghostAnchorPlacement.mode,
    });
  });

  useEffect(() => {
    const container = transcriptContainerRef.current;

    if (!container) {
      return;
    }

    const currentContainer = container;

    function clearPendingSelectionDebounce() {
      if (selectionDebounceTimeoutRef.current === null) {
        return;
      }

      window.clearTimeout(selectionDebounceTimeoutRef.current);
      selectionDebounceTimeoutRef.current = null;
    }

    function handleMouseUp() {
      clearPendingSelectionDebounce();
      selectionDebounceTimeoutRef.current = window.setTimeout(() => {
        selectionDebounceTimeoutRef.current = null;
        finalizeSelection(currentContainer);
      }, 0);
    }

    function handleSelectionStart() {
      setIsGhostTranslationVisible(false);
    }

    function handleSelectionChange() {
      const selection = window.getSelection();

      if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
        setIsGhostTranslationVisible(false);
        return;
      }

      const range = selection.getRangeAt(0);

      if (!currentContainer.contains(range.commonAncestorContainer)) {
        setIsGhostTranslationVisible(false);
      }
    }

    currentContainer.addEventListener("mousedown", handleSelectionStart);
    currentContainer.addEventListener("touchstart", handleSelectionStart);
    currentContainer.addEventListener("mouseup", handleMouseUp);
    currentContainer.addEventListener("touchend", handleMouseUp);
    document.addEventListener("selectionchange", handleSelectionChange);

    return () => {
      clearPendingSelectionDebounce();
      currentContainer.removeEventListener("mousedown", handleSelectionStart);
      currentContainer.removeEventListener("touchstart", handleSelectionStart);
      currentContainer.removeEventListener("mouseup", handleMouseUp);
      currentContainer.removeEventListener("touchend", handleMouseUp);
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, []);

  useEffect(() => {
    if (!selectionNotice) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setSelectionNotice(null);
    }, 2400);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [selectionNotice]);

  useEffect(() => {
    if (!savedSentenceId && !sentenceSaveMessage && !sentenceSaveError) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setSavedSentenceId(null);
      setSentenceSaveMessage(null);
      setSentenceSaveError(null);
    }, 2200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [savedSentenceId, sentenceSaveMessage, sentenceSaveError]);

  useEffect(() => {
    const mediaElement = mediaRef.current;

    if (!mediaElement) {
      return;
    }

    function getEventCurrentTime(event: Event): number | null {
      const currentTarget = event.currentTarget;

      if (!(currentTarget instanceof HTMLMediaElement)) {
        return null;
      }

      return currentTarget.currentTime;
    }

    function handlePlay() {
      setIsMediaPlaying(true);
    }

    function handlePause(event: Event) {
      setIsMediaPlaying(false);
      const currentTime = getEventCurrentTime(event);

      if (currentTime !== null) {
        syncActiveSentenceForTime(currentTime);
      }
    }

    function handleSeeked(event: Event) {
      const currentTime = getEventCurrentTime(event);

      if (currentTime !== null) {
        syncActiveSentenceForTime(currentTime);
      }
    }

    function handleTimeUpdate(event: Event) {
      if (!isMediaPlaying) {
        const currentTime = getEventCurrentTime(event);

        if (currentTime !== null) {
          syncActiveSentenceForTime(currentTime);
        }
      }
    }

    mediaElement.addEventListener("play", handlePlay);
    mediaElement.addEventListener("pause", handlePause);
    mediaElement.addEventListener("ended", handlePause);
    mediaElement.addEventListener("seeked", handleSeeked);
    mediaElement.addEventListener("timeupdate", handleTimeUpdate);
    mediaElement.addEventListener("loadedmetadata", handleSeeked);

    return () => {
      mediaElement.removeEventListener("play", handlePlay);
      mediaElement.removeEventListener("pause", handlePause);
      mediaElement.removeEventListener("ended", handlePause);
      mediaElement.removeEventListener("seeked", handleSeeked);
      mediaElement.removeEventListener("timeupdate", handleTimeUpdate);
      mediaElement.removeEventListener("loadedmetadata", handleSeeked);
    };
  }, [isMediaPlaying]);

  useEffect(() => {
    if (!isMediaPlaying) {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      return;
    }

    function tick() {
      const mediaElement = mediaRef.current;

      if (!mediaElement) {
        return;
      }

      syncActiveSentenceForTime(mediaElement.currentTime);
      animationFrameRef.current = window.requestAnimationFrame(tick);
    }

    animationFrameRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isMediaPlaying]);

  useEffect(() => {
    const activeElement = sentenceRefs.current[activeSentenceIndex];

    activeElement?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [activeSentenceIndex]);

  async function handlePlaySnippet(language: "en" | "de"): Promise<void> {
    if (!selectedPhrase) {
      return;
    }

    const textToSpeak =
      language === "de"
        ? selectedPhrase.phrase
        : analysisResult?.directTranslation ?? "";

    if (!textToSpeak.trim()) {
      return;
    }

    setSidebarError(null);
    setPlayingSnippetLanguage(language);

    try {
      const audioDataUrl = await generateQuickAudio(textToSpeak, language);
      const audio = new Audio(audioDataUrl);
      await audio.play();
    } catch (error) {
      setSidebarError(getErrorMessage(error));
    } finally {
      setPlayingSnippetLanguage(null);
    }
  }

  async function handleSaveCustomFlashcard(): Promise<void> {
    if (!selectedPhrase || !analysisResult) {
      return;
    }

    setSidebarError(null);
    setSelectionNotice(null);
    setIsSavingCustomFlashcard(true);

    try {
      await saveCustomFlashcard(
        selectedPhrase.phrase,
        analysisResult.directTranslation,
        analysisResult.grammarExplanation,
        selectedPhrase.contextSentence,
        {
          itemType: "phrase",
          sourceDocumentId: documentId,
          sourceDocumentTitle: title,
          frontLanguage: "de",
        },
      );
      window.getSelection()?.removeAllRanges();
      setIsGhostTranslationVisible(false);
      clearAnalysis();
      setSelectedPhrase(null);
      setSelectionNotice("Custom flashcard saved.");
    } catch (error) {
      setSidebarError(getErrorMessage(error));
    } finally {
      setIsSavingCustomFlashcard(false);
    }
  }

  function handleSentenceActivate(index: number, sentenceElement: HTMLElement) {
    const activeSelection = normalizeSelectedText(
      window.getSelection()?.toString() ?? "",
    );

    if (activeSelection) {
      return;
    }

    activateWholeSentenceSelection(index, sentenceElement);
    const mediaElement = mediaRef.current;
    const sentence = sentences[index];
    setCurrentPlaybackTime(sentence.startTime ?? 0);

    setActiveSentenceIndex(index);

    if (!mediaElement || sentence.startTime === null) {
      return;
    }

    mediaElement.currentTime = sentence.startTime;
  }

  async function handleSaveSentence(
    event: React.MouseEvent<HTMLButtonElement>,
    sentence: LocalFileReaderProps["sentences"][number],
  ): Promise<void> {
    event.stopPropagation();

    setSentenceSaveError(null);
    setSentenceSaveMessage(null);
    setSavedSentenceId(null);
    setSavingSentenceId(sentence.id);

    try {
      await saveCustomFlashcard(
        sentence.originalText,
        sentence.translatedText,
        "Saved directly from a synced local media transcript sentence.",
        sentence.originalText,
        {
          itemType: "sentence",
          sourceDocumentId: documentId,
          sourceDocumentTitle: title,
          frontLanguage: "de",
        },
      );
      setSavedSentenceId(sentence.id);
      setSentenceSaveMessage("Sentence saved to flashcards.");
    } catch (error) {
      setSentenceSaveError(getErrorMessage(error));
    } finally {
      setSavingSentenceId(null);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(340px,2fr)]">
      <div className="min-w-0">
        <div className="overflow-hidden rounded-2xl bg-white shadow-luxe">
          {mediaKind === "video" ? (
            <div className="aspect-video bg-stone-950">
              <video
                ref={(node) => {
                  mediaRef.current = node;
                }}
                controls
                preload="metadata"
                src={localFilePath}
                className="h-full w-full bg-black object-contain"
              />
            </div>
          ) : (
            <div className="flex min-h-[22rem] flex-col justify-between bg-[linear-gradient(160deg,_rgba(255,255,255,0.98),_rgba(242,236,220,0.94))] px-8 py-8">
              <div>
                <p className="text-sm uppercase tracking-[0.28em] text-stone-400">
                  Uploaded Audio
                </p>
                <h2 className="mt-4 text-3xl font-semibold tracking-tight text-stone-900">
                  {title}
                </h2>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-stone-500">
                  Listen to your uploaded audio on the left while the synced transcript follows it
                  in real time on the right.
                </p>
              </div>

              <div className="rounded-[1.75rem] border border-stone-200/70 bg-white/85 p-5 shadow-luxe-sm">
                <audio
                  ref={(node) => {
                    mediaRef.current = node;
                  }}
                  controls
                  preload="metadata"
                  src={localFilePath}
                  className="w-full"
                />
              </div>
            </div>
          )}
        </div>

        <div className="surface-card shadow-luxe-sm mt-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm uppercase tracking-[0.24em] text-stone-500">
              Local Media Reactor
            </p>
            <button
              type="button"
              onClick={handleToggleTopNavigation}
              className={`rounded-full border px-3 py-1.5 text-xs shadow-sm transition ${
                isTopNavCollapsed
                  ? "border-[#2a8b67] bg-[#2a8b67] text-white hover:bg-[#237b5b]"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {isTopNavCollapsed ? "Show Top Menu" : "Hide Top Menu"}
            </button>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-stone-500">
            {mediaKind === "video"
              ? "Play the uploaded video on the left, let the active transcript line track the current time, and click any sentence to jump to that moment."
              : "Play the uploaded audio on the left, let the active transcript line track the current time, and click any sentence to jump to that moment."}
          </p>
        </div>
      </div>

      <div className="grid min-w-0 gap-5 lg:grid-rows-[minmax(0,1.2fr)_minmax(0,0.9fr)]">
        <div className="relative overflow-hidden rounded-2xl bg-white shadow-luxe">
          {sentenceSaveMessage ? (
            <div className="pointer-events-none absolute bottom-4 right-4 z-30 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 shadow-luxe-sm">
              {sentenceSaveMessage}
            </div>
          ) : null}

          {sentenceSaveError ? (
            <div className="pointer-events-none absolute bottom-4 right-4 z-30 rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-700 shadow-luxe-sm">
              {sentenceSaveError}
            </div>
          ) : null}

          <div className="bg-stone-100/70 px-5 py-5">
            <p className="text-sm uppercase tracking-[0.24em] text-stone-500">
              Synced Transcript
            </p>
            <p className="mt-2 text-sm leading-relaxed text-stone-500">
              Highlight German phrases, save whole sentences, or click a line to seek the local
              media file.
            </p>
          </div>

          <div
            ref={transcriptContainerRef}
            className="relative max-h-[34rem] overflow-y-auto px-4 pb-4 pt-16 lg:max-h-[42rem]"
          >
            {selectedPhrase && isGhostTranslationVisible && ghostTranslationText ? (
              <p
                className={`font-ghost-translation pointer-events-none absolute z-20 max-w-[min(92vw,44rem)] -translate-y-full bg-transparent text-[1.6rem] leading-[0.92] tracking-[0.01em] text-[#2a8b67] sm:max-w-[min(84vw,52rem)] sm:text-[1.85rem] ${
                  selectedPhrase.ghostAnchorMode === "left"
                    ? "text-left"
                    : selectedPhrase.ghostAnchorMode === "right"
                      ? "-translate-x-full text-right"
                      : "-translate-x-1/2 text-center"
                }`}
                style={{
                  top: selectedPhrase.ghostAnchorTop,
                  left: selectedPhrase.ghostAnchorLeft,
                }}
              >
                {ghostTranslationText}
              </p>
            ) : null}

            <div className="space-y-3">
              {sentences.map((sentence, index) => {
                const isActive = index === activeSentenceIndex;
                const isSavingSentence = savingSentenceId === sentence.id;
                const isSentenceSaved = savedSentenceId === sentence.id;

                return (
                  <article
                    key={sentence.id}
                    ref={(node) => {
                      sentenceRefs.current[index] = node;
                    }}
                    data-sentence-index={index}
                    data-context-text={sentence.originalText}
                    onClick={(event) => {
                      handleSentenceActivate(index, event.currentTarget);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        handleSentenceActivate(index, event.currentTarget);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    className={`w-full rounded-2xl px-5 py-5 text-left transition-colors duration-300 ${
                      isActive
                        ? "bg-amber-100 shadow-luxe-sm"
                        : "bg-stone-50/90 hover:bg-stone-100/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-400">
                        {sentence.startTime?.toFixed(1) ?? "0.0"}s
                      </p>
                      <button
                        type="button"
                        onClick={(event) => {
                          void handleSaveSentence(event, sentence);
                        }}
                        disabled={isSavingSentence}
                        className="inline-flex items-center rounded-full bg-white/85 px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-white hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isSavingSentence
                          ? "Saving..."
                          : isSentenceSaved
                            ? "Saved"
                            : "Save Sentence"}
                      </button>
                    </div>
                    <p className="mt-3 select-text text-xl leading-[3.2rem] tracking-tight text-stone-900 sm:leading-[3.45rem]">
                      <PlaybackHighlightedText
                        text={sentence.originalText}
                        activeWordIndex={
                          index === activeSentenceIndex ? activeSentenceWordIndex : null
                        }
                        activeWordClassName="rounded-md bg-amber-300 px-[0.12em] py-[0.02em] text-stone-950 transition-colors duration-100"
                      />
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>

        <aside className="surface-muted shadow-luxe-sm p-6">
          <p className="text-sm uppercase tracking-[0.24em] text-stone-500">
            Analysis
          </p>

          {selectionNotice ? (
            <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {selectionNotice}
            </p>
          ) : null}

          {!selectedPhrase ? (
            <div className="mt-6 rounded-2xl bg-white/70 px-6 py-10 text-center">
              <p className="text-lg font-semibold tracking-tight text-stone-900">
                Highlight any text or click a sentence to analyze...
              </p>
              <p className="mt-3 text-sm leading-relaxed text-stone-500">
                Select German text in the synced transcript to inspect the phrase, hear snippets,
                and save it to your flashcards.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              <div className="rounded-2xl bg-white/75 p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-400">
                  Selected Phrase
                </p>
                <h3 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900">
                  {selectedPhrase.phrase}
                </h3>
                {isAnalyzing ? (
                  <div className="mt-4 space-y-3">
                    <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-[0.72rem] uppercase tracking-[0.18em] text-amber-800">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-amber-600" />
                      <span>Translating...</span>
                    </div>
                    <div className="h-4 w-2/3 animate-pulse rounded-full bg-stone-200" />
                  </div>
                ) : (
                  <p className="mt-3 text-sm leading-relaxed text-stone-600">
                    {analysisResult?.directTranslation ??
                      analysisError ??
                      "Analysis unavailable."}
                  </p>
                )}
              </div>

              {isAnalyzing ? (
                <div className="space-y-4 rounded-2xl bg-[linear-gradient(145deg,_rgba(255,255,255,0.92),_rgba(245,245,244,0.84))] p-5 shadow-sm">
                  <div className="inline-flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1.5 text-[0.72rem] uppercase tracking-[0.18em] text-stone-500">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-stone-400" />
                    <span>Sketching grammar note...</span>
                  </div>
                  <div className="h-4 w-full animate-pulse rounded-full bg-stone-200" />
                  <div className="h-4 w-5/6 animate-pulse rounded-full bg-stone-200" />
                  <div className="h-4 w-2/3 animate-pulse rounded-full bg-stone-200" />
                </div>
              ) : null}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    void handlePlaySnippet("de");
                  }}
                  disabled={playingSnippetLanguage !== null}
                  className="rounded-full bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {playingSnippetLanguage === "de" ? "Playing..." : "Play DE"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handlePlaySnippet("en");
                  }}
                  disabled={playingSnippetLanguage !== null || !analysisResult}
                  className="rounded-full bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {playingSnippetLanguage === "en" ? "Playing..." : "Play EN"}
                </button>
              </div>

              <div className="rounded-2xl bg-white/75 p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-400">
                  Sentence Context
                </p>
                <p className="mt-3 text-base leading-relaxed text-stone-900">
                  {selectedPhrase.contextSentence}
                </p>
                {selectedSentence ? (
                  <p className="mt-4 text-sm leading-relaxed text-stone-500">
                    {selectedSentence.translatedText}
                  </p>
                ) : null}
              </div>

              <div className="rounded-2xl bg-white/75 p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-400">
                  Grammar Notes
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-700">
                  {isAnalyzing
                    ? "Building a short grammar explanation..."
                    : analysisResult?.grammarExplanation ??
                      analysisError ??
                      "Select another phrase to try again."}
                </p>
                <div className="mt-5 border-t border-stone-200 pt-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-400">
                    Context-Aware Explanation
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-700">
                    {isAnalyzing
                      ? "Explaining how this phrase works in the current sentence..."
                      : analysisResult?.contextAwareExplanation ??
                        analysisError ??
                        "Select another phrase to try again."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  void handleSaveCustomFlashcard();
                }}
                disabled={isSavingCustomFlashcard || isAnalyzing || !analysisResult}
                className="w-full rounded-xl bg-amber-700 px-5 py-3 text-sm font-medium text-white transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-amber-400"
              >
                {isSavingCustomFlashcard
                  ? "Saving..."
                  : "Save Custom Flashcard"}
              </button>

              {sidebarError ? (
                <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {sidebarError}
                </p>
              ) : null}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
