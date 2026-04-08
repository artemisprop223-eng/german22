import Link from "next/link";

import { getDueFlashcards } from "@/actions/flashcard-actions";
import { ReviewDeck } from "@/components/ReviewDeck";

export const dynamic = "force-dynamic";

export default async function ReviewPage() {
  const dueFlashcards = await getDueFlashcards();

  return (
    <main className="relative overflow-hidden bg-[linear-gradient(180deg,#f8f4e9_0%,#f2ede2_48%,#ece7dc_100%)] px-4 py-5 sm:px-6 sm:py-7">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute top-16 left-1/2 h-72 w-72 -translate-x-[28rem] rounded-full bg-[#dcebe3] blur-3xl" />
        <div className="absolute top-32 right-[-6rem] h-80 w-80 rounded-full bg-[#e2edf6] blur-3xl" />
        <div className="absolute bottom-0 left-1/2 h-64 w-[34rem] -translate-x-1/2 rounded-full bg-white/50 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-[calc(100vh-11rem)] w-full max-w-[1100px] flex-col">
        <Link
          href="/"
          className="inline-flex w-fit items-center rounded-full border border-white/80 bg-white/75 px-4 py-2 text-sm font-medium text-stone-600 shadow-[0_18px_38px_-28px_rgba(41,37,36,0.35)] backdrop-blur transition hover:-translate-y-0.5 hover:text-stone-900"
        >
          Back to Library
        </Link>

        <ReviewDeck initialCards={dueFlashcards} />
      </div>
    </main>
  );
}
