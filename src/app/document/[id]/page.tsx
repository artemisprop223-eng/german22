import Link from "next/link";
import { notFound } from "next/navigation";

import { getDocumentWithSentences } from "@/actions/document-actions";
import { LocalFileReader } from "@/components/LocalFileReader";
import { ReaderView } from "@/components/ReaderView";
import { YouTubeReader } from "@/components/YouTubeReader";

export const dynamic = "force-dynamic";

type DocumentPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function DocumentPage({ params }: DocumentPageProps) {
  const { id } = await params;
  const documentData = await getDocumentWithSentences(id);

  if (!documentData) {
    notFound();
  }

  const isYouTubeDocument = Boolean(documentData.document.youtubeVideoId);
  const isLocalUploadDocument = Boolean(documentData.document.localFilePath);

  if (!isYouTubeDocument && !isLocalUploadDocument) {
    return (
      <main className="min-h-screen bg-[#eee9dc] px-6 py-4 text-[#1f1f1f]">
        <div className="mx-auto w-full max-w-[1360px]">
          <ReaderView
            documentId={documentData.document.id}
            documentTitle={documentData.document.title}
            sentences={documentData.sentences}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="px-6 py-10">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
        <Link
          href="/"
          className="inline-flex w-fit items-center rounded-full bg-white px-4 py-2 text-sm text-stone-700 shadow-sm transition hover:text-stone-900"
        >
          Back to Library
        </Link>

        <section className="surface-card shadow-luxe p-6 lg:px-8 lg:py-8">
          <p className="text-sm uppercase tracking-[0.3em] text-stone-500">
            Reader
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">
            {documentData.document.title}
          </h1>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-stone-500 sm:text-base">
            {isYouTubeDocument
              ? "Watch the video in sync with its translated transcript, click lines to seek the player, and highlight German phrases for instant analysis."
              : isLocalUploadDocument
                ? "Play your uploaded local video or audio on the left, follow the synced transcript on the right, click lines to jump through the media, and highlight German phrases for instant analysis."
                : "Drag across any German phrase to get instant translation and grammar help in the sidebar, then use the sticky controls to keep practicing continuous shadowing with the generated German audio."}
          </p>
        </section>

        <div>
          {isLocalUploadDocument ? (
            <LocalFileReader
              documentId={documentData.document.id}
              localFilePath={documentData.document.localFilePath!}
              title={documentData.document.title}
              sentences={documentData.sentences}
            />
          ) : (
            <YouTubeReader
              documentId={documentData.document.id}
              documentTitle={documentData.document.title}
              videoId={documentData.document.youtubeVideoId!}
              sentences={documentData.sentences}
            />
          )}
        </div>
      </div>
    </main>
  );
}
