"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import {
  generateAudioForDocument,
  generateQuickAudio,
} from "@/actions/audio-actions";
import { saveCustomFlashcard } from "@/actions/flashcard-actions";
import { PlaybackHighlightedText } from "@/components/PlaybackHighlightedText";
import type { Sentence } from "@/db/schema";
import { useCachedPhraseAnalysis } from "@/hooks/useCachedPhraseAnalysis";
import { getApproximateWordIndexForProgress } from "@/lib/playback-highlighting";

type ReaderViewProps = {
  documentId: string;
  documentTitle: string;
  sentences: Array<
    Pick<
      Sentence,
      "id" | "sequenceOrder" | "originalText" | "translatedText" | "audioFilePath"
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

type AudioNotice = {
  tone: "success" | "error";
  text: string;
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

  const startingElement =
    node instanceof HTMLElement ? node : node.parentElement;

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

function SpeakerIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11 5 6.5 9H4v6h2.5L11 19V5Z" />
      <path d="M15 9.5a4 4 0 0 1 0 5" />
      <path d="M17.8 7a7.5 7.5 0 0 1 0 10" />
    </svg>
  );
}

function LightbulbIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mt-1 h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 18h6" />
      <path d="M10 22h4" />
      <path d="M12 2.5a6.5 6.5 0 0 0-4 11.6c.6.5 1 1.2 1.2 1.9h5.6c.2-.7.6-1.4 1.2-1.9A6.5 6.5 0 0 0 12 2.5Z" />
    </svg>
  );
}

export function ReaderView({
  documentId,
  documentTitle,
  sentences,
}: ReaderViewProps) {
  const router = useRouter();
  const readerLayoutRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const textContainerRef = useRef<HTMLDivElement>(null);
  const analysisPanelRef = useRef<HTMLDivElement>(null);
  const sentenceRefs = useRef<Array<HTMLElement | null>>([]);
  const englishAudioCacheRef = useRef(new Map<string, string>());
  const englishAudioRequestRef = useRef(new Map<string, Promise<string>>());
  const selectionDebounceTimeoutRef = useRef<number | null>(null);
  const hasAttemptedAutoAudioRef = useRef(false);

  const [selectedPhrase, setSelectedPhrase] = useState<SelectedPhraseState | null>(
    null,
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentAudioTime, setCurrentAudioTime] = useState(0);
  const [currentAudioDuration, setCurrentAudioDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGhostTranslationVisible, setIsGhostTranslationVisible] = useState(false);
  const [isTopNavCollapsed, setIsTopNavCollapsed] = useState(false);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [isSavingCustomFlashcard, setIsSavingCustomFlashcard] = useState(false);
  const [hasPlaybackFocus, setHasPlaybackFocus] = useState(false);
  const [audioNotice, setAudioNotice] = useState<AudioNotice | null>(null);
  const [isGeneratingDocumentAudio, setIsGeneratingDocumentAudio] = useState(false);
  const [analysisPanelTop, setAnalysisPanelTop] = useState(0);
  const [isBilingualMode, setIsBilingualMode] = useState(false);
  const [currentPlaybackLanguage, setCurrentPlaybackLanguage] = useState<
    "en" | "de" | null
  >(null);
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
    setCurrentIndex(0);
    setCurrentAudioTime(0);
    setCurrentAudioDuration(0);
    setAnalysisPanelTop(0);
    setIsPlaying(false);
    setHasPlaybackFocus(false);
    setCurrentPlaybackLanguage(null);
  }, [sentences]);

  useEffect(() => {
    hasAttemptedAutoAudioRef.current = false;
    setAudioNotice(null);
    englishAudioCacheRef.current.clear();
    englishAudioRequestRef.current.clear();
  }, [documentId]);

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

  const visibleSentences = sentences;
  const currentSentence = useMemo(
    () => visibleSentences[currentIndex] ?? null,
    [currentIndex, visibleSentences],
  );
  const readyAudioCount = useMemo(
    () => visibleSentences.filter((sentence) => sentence.audioFilePath).length,
    [visibleSentences],
  );
  const hasGeneratedAudio = readyAudioCount > 0;
  const isAudioFullyReady =
    visibleSentences.length > 0 && readyAudioCount === visibleSentences.length;
  const audioStatusText = isGeneratingDocumentAudio
    ? "Preparing high-quality German audio for this text..."
    : isAudioFullyReady
      ? "High-quality German audio is ready in the sticky controls below."
      : hasGeneratedAudio
        ? `German audio is ready for ${readyAudioCount}/${visibleSentences.length} lines. The rest is preparing automatically.`
        : "German audio is preparing automatically so playback is ready as soon as you enter.";

  const selectedSentence = useMemo(() => {
    if (!selectedPhrase) {
      return null;
    }

    return visibleSentences[selectedPhrase.sentenceIndex] ?? null;
  }, [selectedPhrase, visibleSentences]);

  const progressPercentage = useMemo(() => {
    if (visibleSentences.length === 0 || !hasPlaybackFocus) {
      return 0;
    }

    return Math.round(((currentIndex + 1) / visibleSentences.length) * 100);
  }, [currentIndex, hasPlaybackFocus, visibleSentences.length]);

  const ghostTranslationText = analysisResult?.directTranslation ?? null;
  const activeSentenceWordIndex = useMemo(() => {
    if (!currentSentence) {
      return null;
    }

    if (isBilingualMode && currentPlaybackLanguage !== "de") {
      return null;
    }

    const progress =
      currentAudioDuration > 0 ? currentAudioTime / currentAudioDuration : null;

    return getApproximateWordIndexForProgress(
      currentSentence.translatedText,
      progress,
    );
  }, [
    currentAudioDuration,
    currentAudioTime,
    currentPlaybackLanguage,
    currentSentence,
    isBilingualMode,
  ]);

  useEffect(() => {
    setCurrentAudioTime(0);
    setCurrentAudioDuration(0);
  }, [currentSentence?.id]);

  const getEnglishAudioSource = useEffectEvent(
    async (
      sentence: Pick<
        Sentence,
        "id" | "originalText" | "translatedText" | "audioFilePath"
      >,
    ) => {
      const cachedAudio = englishAudioCacheRef.current.get(sentence.id);

      if (cachedAudio) {
        return cachedAudio;
      }

      const inFlightRequest = englishAudioRequestRef.current.get(sentence.id);

      if (inFlightRequest) {
        return inFlightRequest;
      }

      const request = generateQuickAudio(sentence.originalText, "en")
        .then((audioDataUrl) => {
          englishAudioCacheRef.current.set(sentence.id, audioDataUrl);
          englishAudioRequestRef.current.delete(sentence.id);
          return audioDataUrl;
        })
        .catch((error: unknown) => {
          englishAudioRequestRef.current.delete(sentence.id);
          throw error;
        });

      englishAudioRequestRef.current.set(sentence.id, request);

      return request;
    },
  );

  const stopPlayback = useEffectEvent(() => {
    const audioElement = audioRef.current;

    if (!audioElement) {
      return;
    }

    audioElement.pause();
    audioElement.removeAttribute("src");
    audioElement.load();
    setCurrentPlaybackLanguage(null);
    setCurrentAudioTime(0);
    setCurrentAudioDuration(0);
  });

  const playAudioSource = useEffectEvent(
    async (
      audioElement: HTMLAudioElement,
      source: string,
      language: "en" | "de",
      signal: AbortSignal,
    ) =>
      new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(new DOMException("Playback aborted.", "AbortError"));
          return;
        }

        const cleanup = () => {
          audioElement.removeEventListener("ended", handleEnded);
          audioElement.removeEventListener("error", handleError);
          signal.removeEventListener("abort", handleAbort);
        };

        const handleEnded = () => {
          cleanup();
          resolve();
        };

        const handleError = () => {
          cleanup();
          reject(
            new Error(
              language === "en"
                ? "Couldn't play the English audio for this sentence."
                : "Couldn't play the German audio for this sentence.",
            ),
          );
        };

        const handleAbort = () => {
          cleanup();
          audioElement.pause();
          reject(new DOMException("Playback aborted.", "AbortError"));
        };

        signal.addEventListener("abort", handleAbort, { once: true });
        audioElement.addEventListener("ended", handleEnded, { once: true });
        audioElement.addEventListener("error", handleError, { once: true });

        setCurrentPlaybackLanguage(language);
        setCurrentAudioTime(0);
        setCurrentAudioDuration(0);
        audioElement.pause();
        audioElement.src = source;
        audioElement.load();

        void audioElement.play().catch((error: unknown) => {
          cleanup();
          reject(
            error instanceof Error
              ? error
              : new Error("Playback could not start."),
          );
        });
      }),
  );

  const advancePlayback = useEffectEvent(() => {
    setHasPlaybackFocus(true);
    setCurrentIndex((previousIndex) => {
      if (visibleSentences.length === 0) {
        setIsPlaying(false);
        return 0;
      }

      const nextIndex = previousIndex + 1;

      if (nextIndex >= visibleSentences.length) {
        setIsPlaying(false);
        return visibleSentences.length - 1;
      }

      return nextIndex;
    });
  });

  const warmEnglishAudioCache = useEffectEvent((startIndex: number) => {
    const upcomingSentences = visibleSentences.slice(startIndex, startIndex + 2);

    for (const sentence of upcomingSentences) {
      if (!sentence.originalText.trim()) {
        continue;
      }

      void getEnglishAudioSource(sentence).catch(() => {
        // Playback itself will surface any error if this sentence is requested.
      });
    }
  });

  const updateAnalysisPanelPosition = useEffectEvent(() => {
    if (typeof window === "undefined" || window.innerWidth < 768) {
      setAnalysisPanelTop(0);
      return;
    }

    if (!selectedPhrase) {
      setAnalysisPanelTop(0);
      return;
    }

    const readerLayout = readerLayoutRef.current;
    const panelElement = analysisPanelRef.current;
    const sentenceElement = sentenceRefs.current[selectedPhrase.sentenceIndex];

    if (!readerLayout || !panelElement || !sentenceElement) {
      setAnalysisPanelTop(0);
      return;
    }

    const readerLayoutRect = readerLayout.getBoundingClientRect();
    const sentenceRect = sentenceElement.getBoundingClientRect();
    const panelHeight = panelElement.getBoundingClientRect().height;
    const maxTop = Math.max(0, readerLayout.scrollHeight - panelHeight);
    const nextTop = Math.min(
      Math.max(sentenceRect.top - readerLayoutRect.top - 6, 0),
      maxTop,
    );

    setAnalysisPanelTop(nextTop);
  });

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      updateAnalysisPanelPosition();
    });

    function handleResize() {
      updateAnalysisPanelPosition();
    }

    window.addEventListener("resize", handleResize);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
    };
  }, [
    selectedPhrase,
    currentIndex,
    selectionNotice,
    isAnalyzing,
    analysisResult,
    analysisError,
  ]);

  function activateWholeSentenceSelection(sentenceIndex: number, sentenceElement: HTMLElement) {
    const selectionContainer = textContainerRef.current;

    if (!selectionContainer) {
      return;
    }

    const sentenceText = normalizeSelectedText(
      sentenceElement.dataset.contextText ??
        visibleSentences[sentenceIndex]?.translatedText ??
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
      sentenceIndex >= visibleSentences.length
    ) {
      return;
    }

    const contextSentence = normalizeSelectedText(
      sentenceElement?.dataset.contextText ??
        visibleSentences[sentenceIndex]?.translatedText ??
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
    const container = textContainerRef.current;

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
    const audioElement = audioRef.current;

    if (!audioElement) {
      return;
    }

    const currentAudioElement = audioElement;

    if (!currentSentence?.audioFilePath) {
      stopPlayback();

      if (isPlaying) {
        setIsPlaying(false);
      }

      return;
    }

    if (!isPlaying) {
      stopPlayback();
      return;
    }

    const playbackSentence = currentSentence;
    const germanAudioSource = playbackSentence.audioFilePath!;

    if (!germanAudioSource) {
      stopPlayback();
      setIsPlaying(false);
      return;
    }

    const playbackController = new AbortController();

    async function runSentencePlayback() {
      try {
        if (isBilingualMode) {
          const englishAudioSource = await getEnglishAudioSource(playbackSentence);

          if (playbackController.signal.aborted) {
            return;
          }

          await playAudioSource(
            currentAudioElement,
            englishAudioSource,
            "en",
            playbackController.signal,
          );

          if (playbackController.signal.aborted) {
            return;
          }
        }

        await playAudioSource(
          currentAudioElement,
          germanAudioSource,
          "de",
          playbackController.signal,
        );

        if (playbackController.signal.aborted) {
          return;
        }

        advancePlayback();
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === "AbortError"
        ) {
          return;
        }

        setAudioNotice({
          tone: "error",
          text: getErrorMessage(error),
        });
        setIsPlaying(false);
        setCurrentPlaybackLanguage(null);
      }
    }

    void runSentencePlayback();

    return () => {
      playbackController.abort();
      stopPlayback();
    };
  }, [
    currentSentence,
    isBilingualMode,
    isPlaying,
  ]);

  useEffect(() => {
    if (!isBilingualMode || visibleSentences.length === 0) {
      return;
    }

    warmEnglishAudioCache(currentIndex);
  }, [currentIndex, isBilingualMode, visibleSentences.length]);

  const handleGenerateDocumentAudio = useEffectEvent(async () => {
    setSidebarError(null);
    setAudioNotice(null);
    setIsGeneratingDocumentAudio(true);

    try {
      const result = await generateAudioForDocument(documentId);
      setAudioNotice(
        result.generatedCount === 0
          ? {
              tone: "success",
              text: `German audio is already ready for "${documentTitle}".`,
            }
          : {
              tone: "success",
              text: `German audio is ready for "${documentTitle}".`,
            },
      );
      router.refresh();
    } catch (error) {
      setAudioNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setIsGeneratingDocumentAudio(false);
    }
  });

  useEffect(() => {
    if (
      visibleSentences.length === 0 ||
      isAudioFullyReady ||
      isGeneratingDocumentAudio ||
      hasAttemptedAutoAudioRef.current
    ) {
      return;
    }

    hasAttemptedAutoAudioRef.current = true;
    void handleGenerateDocumentAudio();
  }, [
    isAudioFullyReady,
    isGeneratingDocumentAudio,
    visibleSentences.length,
  ]);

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
          sourceDocumentTitle: documentTitle,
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

  function handleSentenceClick(index: number, sentenceElement: HTMLElement) {
    const activeSelection = normalizeSelectedText(
      window.getSelection()?.toString() ?? "",
    );

    if (activeSelection) {
      return;
    }

    activateWholeSentenceSelection(index, sentenceElement);
    setHasPlaybackFocus(true);
    setCurrentIndex(index);
    setIsPlaying(true);
  }

  function handlePrev(): void {
    setHasPlaybackFocus(true);
    setCurrentIndex((previousIndex) =>
      Math.max(0, previousIndex - 1),
    );
  }

  function handleNext(): void {
    setHasPlaybackFocus(true);
    setCurrentIndex((previousIndex) => {
      if (visibleSentences.length === 0) {
        setIsPlaying(false);
        return 0;
      }

      const nextIndex = previousIndex + 1;

      if (nextIndex >= visibleSentences.length) {
        setIsPlaying(false);
        return visibleSentences.length - 1;
      }

      return nextIndex;
    });
  }

  function handleTogglePlayback(): void {
    if (visibleSentences.length === 0 || !currentSentence?.audioFilePath) {
      return;
    }

    if (isPlaying) {
      setIsPlaying(false);
      return;
    }

    setHasPlaybackFocus(true);
    setIsPlaying(true);
  }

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

  return (
    <div
      ref={readerLayoutRef}
      className="grid gap-8 md:grid-cols-[minmax(0,1.08fr)_minmax(300px,0.72fr)]"
    >
      <audio
        ref={audioRef}
        className="hidden"
        onTimeUpdate={(event) => {
          setCurrentAudioTime(event.currentTarget.currentTime);
        }}
        onLoadedMetadata={(event) => {
          setCurrentAudioDuration(event.currentTarget.duration || 0);
          setCurrentAudioTime(event.currentTarget.currentTime);
        }}
        onDurationChange={(event) => {
          setCurrentAudioDuration(event.currentTarget.duration || 0);
        }}
      />

      <div className="min-w-0">
        <div className="mb-6 flex items-start justify-between gap-4">
          <Link
            href="/"
            aria-label="Back to library"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#bdb7a8] text-sm text-white shadow-sm transition hover:bg-[#aba493]"
          >
            &#8592;
          </Link>

          <div className="flex flex-wrap justify-end gap-2">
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

            <button
              type="button"
              onClick={() => {
                setIsBilingualMode((previousMode) => !previousMode);
              }}
              className={`rounded-full border px-4 py-2 text-sm shadow-sm transition ${
                isBilingualMode
                  ? "border-[#2a8b67] bg-[#2a8b67] text-white hover:bg-[#237b5b]"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {isBilingualMode ? "German + English On" : "Show English Below"}
            </button>
          </div>
        </div>

        <div className="mb-6">
          <p className="text-sm text-stone-500">{audioStatusText}</p>
        </div>

        {audioNotice ? (
          <p
            className={`mb-6 rounded-xl px-4 py-3 text-sm shadow-sm ${
              audioNotice.tone === "success"
                ? "bg-white/70 text-[#1f7353]"
                : "bg-rose-50 text-rose-700"
            }`}
          >
            {audioNotice.text}
          </p>
        ) : null}

        <div className="relative">
          <div
            ref={textContainerRef}
            className="relative space-y-7 pb-4 pt-16 text-[1.12rem] text-[#1f1f1f] sm:text-[1.28rem]"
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

            {visibleSentences.map((sentence, index) => {
              const isCurrent = hasPlaybackFocus && index === currentIndex;

              return (
                <article
                  key={sentence.id}
                  ref={(node) => {
                    sentenceRefs.current[index] = node;
                  }}
                  data-sentence-index={index}
                  data-context-text={sentence.translatedText}
                  onClick={(event) => {
                    handleSentenceClick(index, event.currentTarget);
                  }}
                  className={`cursor-pointer rounded-xl px-2 py-1 transition-colors duration-300 ${
                    isCurrent
                      ? "bg-[#2aa86e]/14"
                      : "hover:bg-white/35"
                  }`}
                >
                  <p className="select-text text-[1.1em] leading-[3.35rem] tracking-[-0.01em] text-[#1f1f1f] sm:leading-[3.65rem]">
                    <PlaybackHighlightedText
                      text={sentence.translatedText}
                      activeWordIndex={
                        hasPlaybackFocus && index === currentIndex
                          ? activeSentenceWordIndex
                          : null
                      }
                      activeWordClassName="rounded-md bg-[#f6d25b]/70 px-[0.12em] py-[0.02em] text-[#1a1a1a] transition-colors duration-100"
                    />
                  </p>
                  {isBilingualMode ? (
                    <p className="mt-1 select-none text-[0.98em] font-medium leading-[1.8rem] text-[#8b8577] sm:text-[1.02em]">
                      {sentence.originalText}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>

        <div className="sticky bottom-4 z-20 mt-8 flex justify-center">
          <div className="flex items-center gap-5 rounded-full border border-stone-200/80 bg-white/92 px-5 py-3 text-stone-500 shadow-[0_18px_45px_-28px_rgba(41,37,36,0.45)] backdrop-blur">
            <button
              type="button"
              onClick={handlePrev}
              disabled={visibleSentences.length === 0}
              className="text-3xl text-stone-700 transition hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              &#9664;
            </button>

            <span className="min-w-[4.5rem] text-center text-[1rem]">
              {progressPercentage}%
            </span>

            <button
              type="button"
              onClick={handleTogglePlayback}
              disabled={!currentSentence?.audioFilePath}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-stone-300 text-xl text-white transition hover:bg-stone-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPlaying ? "❚❚" : "▶"}
            </button>

            <button
              type="button"
              onClick={handleNext}
              disabled={visibleSentences.length === 0}
              className="text-3xl text-stone-400 transition hover:text-stone-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              &#9654;
            </button>
          </div>
        </div>
      </div>

      <aside className="relative min-w-0 text-[#2a8b67] md:pl-2 md:pt-6">
        <div
          ref={analysisPanelRef}
          className="md:absolute md:left-2 md:right-0 md:max-h-[calc(100vh-3rem)] md:overflow-y-auto md:pr-2"
          style={{
            top: `${analysisPanelTop}px`,
          }}
        >
        {!selectedPhrase ? (
          <div className="rounded-2xl bg-white/40 px-6 py-8 text-center shadow-sm">
            <p className="text-3xl">
              Highlight any text or click a sentence to analyze...
            </p>
            <p className="mt-4 text-lg leading-relaxed text-[#4a9b7d]">
              The translation and grammar explanation will appear here on the side, just like a
              story companion.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void handlePlaySnippet("de");
                  }}
                  disabled={playingSnippetLanguage !== null}
                  className="mt-1 text-[#2a8b67] transition hover:text-[#1f7353] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <SpeakerIcon />
                </button>

                <div>
                  <div className="text-[2rem] leading-[1.2] text-[#2a8b67]">
                    {selectedPhrase.phrase}
                  </div>
                </div>
              </div>
            </div>

            {selectionNotice ? (
              <p className="rounded-xl bg-white/60 px-4 py-3 text-sm text-[#1f7353] shadow-sm">
                {selectionNotice}
              </p>
            ) : null}

            <div className="space-y-5 text-[1.18rem] leading-[1.75] text-[#58a78a]">
              <div className="rounded-[1.6rem] bg-white/55 px-5 py-5 shadow-sm">
                {isAnalyzing ? (
                  <div className="space-y-3">
                    <div className="inline-flex items-center gap-2 rounded-full bg-[#f5fbf7] px-3 py-1.5 text-[0.72rem] uppercase tracking-[0.18em] text-[#2a8b67]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[#2a8b67]" />
                      <span>Translating...</span>
                    </div>
                    <div className="h-4 w-2/3 animate-pulse rounded-full bg-[#d8eadf]" />
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <LightbulbIcon />
                    <p className="text-[1.28rem] leading-[1.6] text-[#2a8b67]">
                      {analysisResult?.directTranslation ??
                        analysisError ??
                        "Analysis unavailable."}
                    </p>
                  </div>
                )}
              </div>

              <div className="rounded-[1.6rem] bg-white/55 px-5 py-5 shadow-sm">
                <p className="text-[0.72rem] uppercase tracking-[0.22em] text-[#7ba38f]">
                  Grammar Note
                </p>
                {isAnalyzing ? (
                  <div className="mt-4 space-y-3">
                    <div className="h-4 w-full animate-pulse rounded-full bg-[#d8eadf]" />
                    <div className="h-4 w-11/12 animate-pulse rounded-full bg-[#d8eadf]" />
                    <div className="h-4 w-5/6 animate-pulse rounded-full bg-[#d8eadf]" />
                    <div className="h-4 w-3/4 animate-pulse rounded-full bg-[#d8eadf]" />
                    <div className="pt-2">
                      <div className="h-3 w-40 animate-pulse rounded-full bg-[#cde4d7]" />
                      <div className="mt-3 h-4 w-full animate-pulse rounded-full bg-[#d8eadf]" />
                      <div className="mt-3 h-4 w-4/5 animate-pulse rounded-full bg-[#d8eadf]" />
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-3">
                      {analysisResult?.grammarExplanation ??
                        analysisError ??
                        "Select another phrase to try again."}
                    </p>
                    <div className="mt-5 border-t border-[#d5e7dd] pt-4">
                      <p className="text-[0.72rem] uppercase tracking-[0.22em] text-[#7ba38f]">
                        Context-Aware Explanation
                      </p>
                      <p className="mt-3">
                        {analysisResult?.contextAwareExplanation ??
                          analysisError ??
                          "Select another phrase to try again."}
                      </p>
                    </div>
                    <p className="mt-4 text-[#2a8b67]">
                      {selectedPhrase.contextSentence}
                    </p>
                    {selectedSentence ? (
                      <p className="mt-3 text-base text-[#79b9a2]">
                        {selectedSentence.originalText}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  void handlePlaySnippet("en");
                }}
                disabled={playingSnippetLanguage !== null || !analysisResult}
                className="rounded-full bg-white px-4 py-2 text-sm text-stone-700 shadow-sm transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {playingSnippetLanguage === "en" ? "Playing..." : "Play translation"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleSaveCustomFlashcard();
                }}
                disabled={isSavingCustomFlashcard || isAnalyzing || !analysisResult}
                className="rounded-full bg-amber-700 px-4 py-2 text-sm text-white shadow-sm transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-amber-400"
              >
                {isSavingCustomFlashcard ? "Saving..." : "Save Custom Flashcard"}
              </button>
            </div>

            {sidebarError ? (
              <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {sidebarError}
              </p>
            ) : null}
          </div>
        )}
        </div>
      </aside>
    </div>
  );
}
