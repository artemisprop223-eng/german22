"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Volume2 } from "lucide-react";

import { generateQuickAudio } from "@/actions/audio-actions";
import {
  processReview,
  type DueFlashcard,
} from "@/actions/flashcard-actions";

type ReviewDeckProps = {
  initialCards: DueFlashcard[];
};

type ReviewGrade = "easy" | "good" | "hard";

type SessionHeaderProps = {
  progressValue: number;
};

type StudyCardFaceProps = {
  isPlayingAudio: boolean;
  onPlayAudio: () => void;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

const reviewActions: Array<{
  grade: ReviewGrade;
  label: string;
  hint: string;
  className: string;
}> = [
  {
    grade: "hard",
    label: "Hard",
    hint: "Needs more reps",
    className:
      "border-stone-200 bg-white/90 text-stone-700 hover:border-stone-300 hover:bg-white",
  },
  {
    grade: "good",
    label: "Good",
    hint: "Right on track",
    className:
      "border-[#365f53] bg-[#365f53] text-white hover:border-[#2f544a] hover:bg-[#2f544a]",
  },
  {
    grade: "easy",
    label: "Easy",
    hint: "Feels automatic",
    className:
      "border-[#d4e1d9] bg-[#e8f0ea] text-[#24463d] hover:border-[#c6d8cc] hover:bg-[#dee9e2]",
  },
];

function SessionHeader({
  progressValue,
}: SessionHeaderProps) {
  return (
    <section className="w-full max-w-[760px]">
      <div
        className="h-2 overflow-hidden rounded-full bg-[#dbe8df]/95 shadow-[inset_0_1px_2px_rgba(46,111,88,0.12)]"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,#58a386_0%,#2e6f58_100%)] transition-[width] duration-500 ease-out"
          style={{ width: `${progressValue}%` }}
        />
      </div>
    </section>
  );
}

function StudyCardFace({
  isPlayingAudio,
  onPlayAudio,
  children,
  className,
  style,
}: StudyCardFaceProps) {
  return (
    <section
      className={`col-start-1 row-start-1 flex min-h-[28rem] flex-col rounded-[32px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f1f7f3_100%)] p-5 shadow-[0_36px_80px_-46px_rgba(35,78,61,0.32)] [backface-visibility:hidden] sm:min-h-[31rem] sm:p-8 ${className ?? ""}`}
      style={style}
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onPlayAudio}
          disabled={isPlayingAudio}
          className={`relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c9e83]/40 ${
            isPlayingAudio
              ? "border-[#b4d4c1] bg-[#e8f3ec] text-[#2e6f58] shadow-[0_0_0_8px_rgba(76,158,131,0.12)]"
              : "border-[#dbe8df] bg-white/92 text-[#3f6d5c] shadow-[0_20px_44px_-34px_rgba(35,78,61,0.28)] hover:-translate-y-0.5 hover:text-[#214c3c]"
          } disabled:cursor-not-allowed disabled:opacity-100`}
          aria-label={isPlayingAudio ? "Playing audio" : "Play phrase audio"}
        >
          {isPlayingAudio ? (
            <span className="absolute inset-0 rounded-full border border-[#86b69b] animate-pulse" />
          ) : null}
          <Volume2 className="relative h-5 w-5" />
        </button>
      </div>

      {children}
    </section>
  );
}

export function ReviewDeck({ initialCards }: ReviewDeckProps) {
  const [cards, setCards] = useState(initialCards);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const currentCard = cards[0] ?? null;
  const totalCards = initialCards.length;
  const reviewedCards = totalCards - cards.length;
  const progressValue =
    totalCards === 0 ? 100 : Math.round((reviewedCards / totalCards) * 100);

  useEffect(() => {
    setIsFlipped(false);
    setReviewError(null);
    setIsPlayingAudio(false);

    const activeAudio = audioRef.current;

    if (!activeAudio) {
      return;
    }

    activeAudio.pause();
    activeAudio.currentTime = 0;
    audioRef.current = null;
  }, [currentCard?.id]);

  useEffect(() => {
    return () => {
      const activeAudio = audioRef.current;

      if (!activeAudio) {
        return;
      }

      activeAudio.pause();
      activeAudio.currentTime = 0;
      audioRef.current = null;
    };
  }, []);

  async function handlePlayGerman(): Promise<void> {
    if (!currentCard || isPlayingAudio) {
      return;
    }

    setReviewError(null);
    setIsPlayingAudio(true);

    try {
      const audioDataUrl = await generateQuickAudio(currentCard.frontText, "de");
      const audio = new Audio(audioDataUrl);
      audioRef.current = audio;

      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
        }

        setIsPlayingAudio(false);
      };
      audio.onerror = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
        }

        setReviewError("Audio playback failed. Please try again.");
        setIsPlayingAudio(false);
      };

      await audio.play();
    } catch (error) {
      const activeAudio = audioRef.current;

      if (activeAudio) {
        activeAudio.pause();
        activeAudio.currentTime = 0;
        audioRef.current = null;
      }

      setReviewError(getErrorMessage(error));
      setIsPlayingAudio(false);
    }
  }

  async function handleReview(grade: ReviewGrade): Promise<void> {
    if (!currentCard) {
      return;
    }

    setReviewError(null);
    setIsSubmittingReview(true);

    try {
      await processReview(currentCard.id, grade);

      const activeAudio = audioRef.current;

      if (activeAudio) {
        activeAudio.pause();
        activeAudio.currentTime = 0;
        audioRef.current = null;
      }

      setCards((previousCards) =>
        previousCards.filter((card) => card.id !== currentCard.id),
      );
      setIsFlipped(false);
    } catch (error) {
      setReviewError(getErrorMessage(error));
    } finally {
      setIsSubmittingReview(false);
    }
  }

  if (!currentCard) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-8 py-8 sm:py-12">
        <SessionHeader progressValue={progressValue} />

        <div className="w-full max-w-[760px] rounded-[32px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f1f7f3_100%)] px-6 py-12 text-center shadow-[0_36px_80px_-46px_rgba(35,78,61,0.32)] sm:px-10">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#e7f0ea] text-sm font-semibold uppercase tracking-[0.24em] text-[#2e6f58] shadow-[0_20px_44px_-34px_rgba(41,37,36,0.32)]">
            Done
          </div>

          <p className="mt-8 text-3xl font-semibold tracking-[-0.03em] text-stone-900 sm:text-4xl">
            No cards are waiting right now.
          </p>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-stone-500 sm:text-lg">
            More flashcards will appear here automatically when they come due
            again.
          </p>

          <div className="mt-8 flex justify-center">
            <Link
              href="/"
              className="inline-flex items-center rounded-full border border-white/85 bg-white/85 px-5 py-3 text-sm font-medium text-stone-700 shadow-[0_20px_44px_-34px_rgba(41,37,36,0.4)] transition hover:-translate-y-0.5 hover:text-stone-900"
            >
              Return to Library
            </Link>
          </div>
        </div>

        {reviewError ? (
          <p
            className="rounded-full bg-rose-50 px-4 py-2 text-sm text-rose-700"
            aria-live="polite"
          >
            {reviewError}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 py-8 sm:py-12">
      <SessionHeader progressValue={progressValue} />

      <div
        className="w-full max-w-[760px]"
        style={{
          perspective: "1800px",
        }}
      >
        <div
          className="grid transition-transform duration-[700ms] ease-[cubic-bezier(0.2,0.82,0.2,1)] [transform-style:preserve-3d]"
          style={{
            transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
          }}
        >
          <StudyCardFace
            isPlayingAudio={isPlayingAudio}
            onPlayAudio={() => {
              void handlePlayGerman();
            }}
          >
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center sm:py-10">
              <div className="w-full">
                <p className="mx-auto max-w-[16ch] text-[clamp(2.2rem,5vw,4.3rem)] font-semibold leading-[1.05] tracking-[-0.05em] text-stone-900">
                  {currentCard.frontText}
                </p>
              </div>
            </div>
          </StudyCardFace>

          <StudyCardFace
            isPlayingAudio={isPlayingAudio}
            onPlayAudio={() => {
              void handlePlayGerman();
            }}
            style={{ transform: "rotateY(180deg)" }}
          >
            <div className="flex flex-1 flex-col justify-center gap-6 py-6 sm:py-8">
              <div className="text-center">
                <p className="mx-auto max-w-[15ch] text-[clamp(2rem,4.8vw,3.8rem)] font-semibold leading-[1.08] tracking-[-0.05em] text-stone-900">
                  {currentCard.backText}
                </p>
              </div>

              <div className="rounded-[28px] border border-[#e0ebe4] bg-white/86 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] sm:p-6">
                <p className="text-lg font-medium leading-relaxed text-stone-800 sm:text-xl">
                  {currentCard.contextSentence}
                </p>
              </div>
            </div>
          </StudyCardFace>
        </div>
      </div>

      <div className="w-full max-w-[760px]">
        {isFlipped ? (
          <div className="space-y-4">
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setReviewError(null);
                }}
                disabled={isSubmittingReview}
                className="inline-flex items-center rounded-full border border-[#dbe8df] bg-white/80 px-4 py-2 text-sm font-medium text-[#4d6e61] shadow-[0_20px_44px_-34px_rgba(35,78,61,0.28)] transition hover:-translate-y-0.5 hover:text-[#214c3c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c9e83]/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                View prompt
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {reviewActions.map((action) => (
                <button
                  key={action.grade}
                  type="button"
                  onClick={() => {
                    void handleReview(action.grade);
                  }}
                  disabled={isSubmittingReview}
                  className={`flex min-h-[4.75rem] flex-col justify-center rounded-[24px] border px-5 py-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c9e83]/40 hover:-translate-y-0.5 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 ${action.className}`}
                >
                  <span className="text-lg font-semibold tracking-tight">
                    {action.label}
                  </span>
                  <span className="mt-1 text-sm opacity-80">{action.hint}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setIsFlipped(true);
                setReviewError(null);
              }}
              className="inline-flex items-center justify-center rounded-full bg-[#2e6f58] px-8 py-3.5 text-base font-medium text-white shadow-[0_22px_46px_-28px_rgba(35,78,61,0.5)] transition hover:-translate-y-0.5 hover:bg-[#275c49] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2e6f58]/20"
            >
              Show Answer
            </button>
          </div>
        )}
      </div>

      {reviewError ? (
        <p
          className="rounded-full bg-rose-50 px-4 py-2 text-sm text-rose-700"
          aria-live="polite"
        >
          {reviewError}
        </p>
      ) : null}
    </div>
  );
}
