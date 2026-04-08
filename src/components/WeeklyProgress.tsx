"use client";

import { useMemo, useState } from "react";

import { Flame } from "lucide-react";

import { type WeeklyStat } from "@/actions/stats-actions";
import {
  DAILY_WORDS_PRACTICED_GOAL,
  DAILY_WORDS_READ_GOAL,
} from "@/lib/stats";

type WeeklyProgressProps = {
  isLoading?: boolean;
  stats: WeeklyStat[];
};

const PRACTICE_SCALE = DAILY_WORDS_READ_GOAL / DAILY_WORDS_PRACTICED_GOAL;

function getFallbackStats(): WeeklyStat[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (6 - index));

    return {
      date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(
        day.getDate(),
      ).padStart(2, "0")}`,
      dayName: new Intl.DateTimeFormat("en-US", {
        weekday: "short",
      })
        .format(day)
        .slice(0, 1)
        .toUpperCase(),
      wordsRead: 0,
      wordsPracticed: 0,
    };
  });
}

function getScaledPracticeValue(wordsPracticed: number): number {
  return wordsPracticed * PRACTICE_SCALE;
}

function isGoalMet(day: WeeklyStat): boolean {
  return (
    day.wordsRead >= DAILY_WORDS_READ_GOAL ||
    day.wordsPracticed >= DAILY_WORDS_PRACTICED_GOAL
  );
}

function getCurrentStreak(stats: WeeklyStat[]): number {
  let streak = 0;

  for (let index = stats.length - 1; index >= 0; index -= 1) {
    if (!isGoalMet(stats[index])) {
      break;
    }

    streak += 1;
  }

  return streak;
}

function getBarHeight(value: number, maxValue: number): string {
  if (value <= 0) {
    return "0%";
  }

  return `${Math.max(8, Math.round((value / maxValue) * 100))}%`;
}

function formatTooltipDate(value: string): string {
  const parsedDate = new Date(`${value}T00:00:00`);
  const parts = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).formatToParts(parsedDate);

  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";

  return `${weekday} ${day} ${month}`.trim();
}

export function WeeklyProgress({
  isLoading = false,
  stats,
}: WeeklyProgressProps) {
  const displayStats = useMemo(
    () => (stats.length === 7 ? stats : getFallbackStats()),
    [stats],
  );
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const activeDate = hoveredDate ?? displayStats[displayStats.length - 1]?.date ?? null;
  const activeIndex = Math.max(
    0,
    displayStats.findIndex((day) => day.date === activeDate),
  );
  const activeDay = displayStats[activeIndex] ?? null;

  const streak = useMemo(() => getCurrentStreak(displayStats), [displayStats]);
  const maxValue = useMemo(
    () =>
      Math.max(
        DAILY_WORDS_READ_GOAL,
        ...displayStats.flatMap((day) => [
          day.wordsRead,
          getScaledPracticeValue(day.wordsPracticed),
        ]),
      ),
    [displayStats],
  );
  const goalLineOffset = Math.min(
    100,
    Math.round((DAILY_WORDS_READ_GOAL / maxValue) * 100),
  );

  const title = isLoading
    ? "Loading Your Progress"
    : streak > 0
      ? `You Have A ${streak} Day Streak`
      : "Start Your Daily Streak";

  return (
    <section>
      <div className="mx-auto max-w-5xl text-center">
        <h2
          className="text-3xl leading-tight font-semibold tracking-tight text-[#353535] sm:text-[3rem]"
        >
          {title}
        </h2>
        <p className="mx-auto mt-4 max-w-3xl text-base leading-relaxed text-[#49453f] sm:text-[1.25rem] sm:leading-[1.4]">
          {`Read ${DAILY_WORDS_READ_GOAL} words or practice ${DAILY_WORDS_PRACTICED_GOAL} flashcards every day to keep it going.`}
        </p>
      </div>

      <div className="relative mt-8 rounded-[2rem] bg-[#6ab38f] px-4 pb-7 pt-6 shadow-[0_30px_70px_-40px_rgba(58,74,58,0.5)] sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-center gap-6 text-white">
          <div className="flex items-center gap-3">
            <span className="h-5 w-5 rounded-sm bg-[#73f49d]" />
            <span
              className="text-base font-semibold tracking-tight sm:text-[1.3rem]"
            >
              Words Read
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="h-5 w-5 rounded-sm bg-[#356a77]" />
            <span
              className="text-base font-semibold tracking-tight sm:text-[1.3rem]"
            >
              Words Practiced
            </span>
          </div>
        </div>

        <div className="relative mx-auto mt-6 max-w-3xl px-1 pb-2 pt-24 sm:px-4">
          {activeDay ? (
            <div
              className="pointer-events-none absolute top-0 z-20 w-[16rem] max-w-[calc(100%-0.5rem)] -translate-x-1/2 rounded-[1.1rem] bg-white px-4 py-3 text-left text-[#2e2b28] shadow-[0_18px_38px_-24px_rgba(40,36,33,0.55)]"
              style={{
                left: `clamp(8rem, ${((activeIndex + 0.5) / displayStats.length) * 100}%, calc(100% - 8rem))`,
              }}
            >
              <p
                className="text-[1.2rem] leading-none font-semibold tracking-tight text-[#363330] sm:text-[1.35rem]"
              >
                {formatTooltipDate(activeDay.date)}
              </p>
              <p className="mt-4 text-[1rem] leading-none text-[#2f2b28] sm:text-[1.1rem]">
                {`Words Read: ${activeDay.wordsRead}`}
              </p>
              <p className="mt-3 text-[1rem] leading-none text-[#2f2b28] sm:text-[1.1rem]">
                {`Words Practiced: ${activeDay.wordsPracticed}`}
              </p>
            </div>
          ) : null}

          <div className="relative h-52 sm:h-56">
            <div
              className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-white/55"
              style={{
                bottom: `${goalLineOffset}%`,
              }}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-white/95" />

            <div className="grid h-full grid-cols-7 gap-2 sm:gap-4">
              {displayStats.map((day, index) => {
                const readHeight = getBarHeight(day.wordsRead, maxValue);
                const practicedHeight = getBarHeight(
                  getScaledPracticeValue(day.wordsPracticed),
                  maxValue,
                );
                const goalMet = isGoalMet(day);
                const hasActivity = day.wordsRead > 0 || day.wordsPracticed > 0;
                const isActive = activeIndex === index;

                return (
                  <button
                    key={day.date}
                    type="button"
                    onMouseEnter={() => {
                      setHoveredDate(day.date);
                    }}
                    onMouseLeave={() => {
                      setHoveredDate(null);
                    }}
                    onFocus={() => {
                      setHoveredDate(day.date);
                    }}
                    onBlur={() => {
                      setHoveredDate(null);
                    }}
                    className="group flex flex-col items-center justify-end rounded-[1.1rem] px-0.5 pb-0 pt-2 outline-none transition-transform duration-200 hover:-translate-y-0.5 focus-visible:-translate-y-0.5"
                    aria-label={`${formatTooltipDate(day.date)}: ${day.wordsRead} words read, ${day.wordsPracticed} words practiced.`}
                  >
                    <div
                      className={`relative flex h-full w-full items-end justify-center rounded-[1rem] bg-white/8 px-1.5 pb-2 pt-4 transition-colors duration-200 sm:px-2 ${
                        isActive ? "bg-white/14" : "group-hover:bg-white/12"
                      }`}
                    >
                      <div className="pointer-events-none absolute inset-x-1.5 top-3 bottom-2 rounded-[0.8rem] border border-white/10 bg-white/4 sm:inset-x-2" />
                      <div className="relative flex h-full items-end justify-center gap-1.5 sm:gap-2">
                        <div
                          className={`w-3 rounded-t-[0.8rem] bg-[#73f49d] transition-[height,transform,opacity] duration-300 sm:w-4 ${
                            isLoading ? "animate-pulse opacity-60" : ""
                          } ${isActive ? "scale-y-[1.02]" : ""}`}
                          style={{
                            height: readHeight,
                            opacity: day.wordsRead > 0 ? 1 : 0,
                          }}
                        />
                        <div
                          className={`w-3 rounded-t-[0.8rem] bg-[#356a77] transition-[height,transform,opacity] duration-300 sm:w-4 ${
                            isLoading ? "animate-pulse opacity-70" : ""
                          } ${isActive ? "scale-y-[1.02]" : ""}`}
                          style={{
                            height: practicedHeight,
                            opacity: day.wordsPracticed > 0 ? 1 : 0,
                          }}
                        />
                      </div>
                    </div>

                    <span
                      className="mt-3 text-lg leading-none font-semibold text-white sm:text-[1.45rem]"
                    >
                      {day.dayName}
                    </span>
                    <Flame
                      className={`mt-3 h-6 w-6 transition-colors duration-300 sm:h-7 sm:w-7 ${
                        goalMet
                          ? "fill-white text-white"
                          : hasActivity
                            ? "fill-white/25 text-white/25"
                            : "text-white/18"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
