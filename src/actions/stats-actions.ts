"use server";

import { gte, sql } from "drizzle-orm";

import { db } from "@/db";
import { dailyStats } from "@/db/schema";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export type WeeklyStat = {
  date: string;
  dayName: string;
  wordsRead: number;
  wordsPracticed: number;
};

function getDayName(date: Date): string {
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
  }).format(date);

  return weekday.slice(0, 1).toUpperCase();
}

function getDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function getStartOfToday(): Date {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function normalizeCount(count: number, label: string): number {
  if (!Number.isFinite(count) || count < 0) {
    throw new Error(`${label} must be a non-negative number.`);
  }

  return Math.floor(count);
}

export async function logWordsRead(count: number): Promise<void> {
  const normalizedCount = normalizeCount(count, "Words read");

  if (normalizedCount === 0) {
    return;
  }

  const todayKey = getDateKey(getStartOfToday());

  await db
    .insert(dailyStats)
    .values({
      date: todayKey,
      wordsRead: normalizedCount,
      wordsPracticed: 0,
    })
    .onConflictDoUpdate({
      target: dailyStats.date,
      set: {
        wordsRead: sql`${dailyStats.wordsRead} + ${normalizedCount}`,
      },
    });
}

export async function logWordsPracticed(count: number): Promise<void> {
  const normalizedCount = normalizeCount(count, "Words practiced");

  if (normalizedCount === 0) {
    return;
  }

  const todayKey = getDateKey(getStartOfToday());

  await db
    .insert(dailyStats)
    .values({
      date: todayKey,
      wordsRead: 0,
      wordsPracticed: normalizedCount,
    })
    .onConflictDoUpdate({
      target: dailyStats.date,
      set: {
        wordsPracticed: sql`${dailyStats.wordsPracticed} + ${normalizedCount}`,
      },
    });
}

export async function getWeeklyStats(): Promise<WeeklyStat[]> {
  const today = getStartOfToday();
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - 6);

  const firstDateKey = getDateKey(firstDay);

  const rows = await db
    .select({
      date: dailyStats.date,
      wordsRead: dailyStats.wordsRead,
      wordsPracticed: dailyStats.wordsPracticed,
    })
    .from(dailyStats)
    .where(gte(dailyStats.date, firstDateKey))
    ;

  const rowsByDate = new Map(rows.map((row) => [row.date, row]));

  return Array.from({ length: 7 }, (_, index) => {
    const currentDay = new Date(firstDay.getTime() + index * DAY_IN_MS);
    const dateKey = getDateKey(currentDay);
    const row = rowsByDate.get(dateKey);

    return {
      date: dateKey,
      dayName: getDayName(currentDay),
      wordsRead: row?.wordsRead ?? 0,
      wordsPracticed: row?.wordsPracticed ?? 0,
    };
  });
}
