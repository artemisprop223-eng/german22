"use client";

import { upload } from "@vercel/blob/client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Flame, Trash2 } from "lucide-react";

import {
  generateAudioForDocument,
  generateQuickAudio,
} from "@/actions/audio-actions";
import {
  deleteDocument,
  getDocuments,
  type LibraryDocumentRecord,
} from "@/actions/db-actions";
import {
  deleteSavedSentence,
  getDueFlashcardCount,
  getFlashcardCount,
  getSavedSentenceFlashcards,
  type SavedSentenceRecord,
} from "@/actions/flashcard-actions";
import { ingestEnglishText } from "@/actions/ingest";
import { getApiKeyStatus } from "@/actions/settings-actions";
import { getWeeklyStats, type WeeklyStat } from "@/actions/stats-actions";
import { transcribeAndProcess } from "@/actions/upload-actions";
import { ingestYouTubeVideo } from "@/actions/youtube-actions";
import { WeeklyProgress } from "@/components/WeeklyProgress";
import { createReadableDocumentTitle } from "@/lib/document-titles";
import {
  acceptedLocalMediaFiles,
  formatMediaFileSize,
  resolveUploadFileExtension,
  isWithinWhisperUploadLimit,
  maxWhisperUploadSizeLabel,
} from "@/lib/local-media";

type Notice = {
  tone: "success" | "error";
  text: string;
};

type WorkspaceSection = "home" | "library" | "saved" | "import";

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function parseStoredDate(value: string): Date | null {
  const normalizedValue = value.includes("T")
    ? value
    : `${value.replace(" ", "T")}Z`;
  const parsedDate = new Date(normalizedValue);

  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return parsedDate;
}

function formatCreatedAt(value: string): string {
  const parsedDate = parseStoredDate(value);

  if (!parsedDate) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsedDate);
}

function BunnyIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="18" y="4" width="10" height="26" rx="5" fill="#ffffff" stroke="#111111" strokeWidth="4" />
      <rect x="36" y="4" width="10" height="26" rx="5" fill="#ffffff" stroke="#111111" strokeWidth="4" />
      <rect x="10" y="22" width="44" height="38" rx="18" fill="#ffffff" stroke="#111111" strokeWidth="4" />
      <circle cx="26" cy="40" r="3" fill="#111111" />
      <circle cx="38" cy="40" r="3" fill="#111111" />
      <rect x="30" y="46" width="4" height="8" rx="2" fill="#111111" />
    </svg>
  );
}

function QueueIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7.5h16" />
      <path d="M4 12h16" />
      <path d="M4 16.5h10" />
    </svg>
  );
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m8 6 10 6-10 6V6Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function AudioIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 14v-4h4l5-4v12l-5-4H5Z" />
      <path d="M18 9.5a4 4 0 0 1 0 5" />
    </svg>
  );
}

function ArrowUpRightIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

function getNoticeClasses(tone: Notice["tone"]): string {
  return tone === "success"
    ? "bg-[#e6efe8] text-[#2e6f58]"
    : "bg-[#f8e4e4] text-[#9b3f3f]";
}

function getUploadErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (/network\s*error|failed to fetch|fetch resource/i.test(error.message)) {
      return `The upload request failed before transcription completed. If this was a video file, the most common cause is a file larger than ${maxWhisperUploadSizeLabel}. Try a smaller file and, if needed, restart the dev server once so the new upload limit is picked up.`;
    }

    return error.message;
  }

  return "The upload failed. Please try again.";
}

function getDocumentTypeLabel(document: Pick<LibraryDocumentRecord, "youtubeVideoId" | "localFilePath">): string {
  if (document.youtubeVideoId) {
    return "YouTube Import";
  }

  if (document.localFilePath) {
    return "Upload Import";
  }

  return "Text Import";
}

function getDocumentCardBadge(document: Pick<LibraryDocumentRecord, "youtubeVideoId" | "localFilePath">): string {
  if (document.youtubeVideoId) {
    return "Video";
  }

  if (document.localFilePath) {
    return "Upload";
  }

  return "Text";
}

function formatWordCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function getLibraryPalette(document: Pick<LibraryDocumentRecord, "youtubeVideoId" | "localFilePath">): {
  surface: string;
  accent: string;
  chip: string;
  badge: string;
} {
  if (document.youtubeVideoId) {
    return {
      surface:
        "border-[#dbe9e3] bg-[linear-gradient(180deg,#fffefb_0%,#eef6f1_100%)] shadow-[0_26px_56px_-40px_rgba(35,78,61,0.28)]",
      accent: "bg-[linear-gradient(90deg,#67b393_0%,#2e6f58_100%)] text-[#2a6451]",
      chip: "bg-[#edf7f2] text-[#2e6f58]",
      badge: "Video",
    };
  }

  if (document.localFilePath) {
    return {
      surface:
        "border-[#dfe8ee] bg-[linear-gradient(180deg,#fffefb_0%,#eff5f8_100%)] shadow-[0_26px_56px_-40px_rgba(53,86,113,0.22)]",
      accent: "bg-[linear-gradient(90deg,#8bbada_0%,#5c89ab_100%)] text-[#31556e]",
      chip: "bg-[#edf5fb] text-[#466d87]",
      badge: "Media",
    };
  }

  return {
    surface:
      "border-[#ece3cc] bg-[linear-gradient(180deg,#fffefb_0%,#fbf4df_100%)] shadow-[0_26px_56px_-40px_rgba(96,78,16,0.18)]",
    accent: "bg-[linear-gradient(90deg,#f0d98b_0%,#ddb968_100%)] text-[#7c5a00]",
    chip: "bg-[#fff7df] text-[#8a6a14]",
    badge: "Text",
  };
}

function getSavedSentenceSourceLabel(sentence: Pick<SavedSentenceRecord, "sourceDocumentTitle">): string {
  return sentence.sourceDocumentTitle?.trim() || "Source unavailable";
}

function getSavedSentenceLanguage(language: SavedSentenceRecord["frontLanguage"]): "de" | "en" {
  return language === "en" ? "en" : "de";
}

function getLibraryDisplayTitle(
  document: Pick<LibraryDocumentRecord, "title" | "youtubeVideoId" | "localFilePath">,
): string {
  if (document.youtubeVideoId) {
    return document.title;
  }

  const normalizedTitle = document.title
    .replace(/^Upload\s*·\s*/i, "")
    .trim();

  return createReadableDocumentTitle(normalizedTitle, document.title);
}

function getWorkspaceSectionFromHash(hash: string): WorkspaceSection {
  if (hash === "#library") {
    return "library";
  }

  if (hash === "#saved-sentences") {
    return "saved";
  }

  if (hash === "#import") {
    return "import";
  }

  return "home";
}

export default function Home() {
  const savedSentenceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [documents, setDocuments] = useState<LibraryDocumentRecord[]>([]);
  const [savedSentences, setSavedSentences] = useState<SavedSentenceRecord[]>([]);
  const [flashcardCount, setFlashcardCount] = useState(0);
  const [dueReviewCount, setDueReviewCount] = useState(0);
  const [weeklyStats, setWeeklyStats] = useState<WeeklyStat[]>([]);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [workspaceSection, setWorkspaceSection] = useState<WorkspaceSection>("home");
  const [ingestMode, setIngestMode] = useState<"text" | "youtube" | "upload">("text");
  const [librarySearch, setLibrarySearch] = useState("");
  const [savedSentenceSearch, setSavedSentenceSearch] = useState("");
  const [textToProcess, setTextToProcess] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [selectedUploadFileName, setSelectedUploadFileName] = useState("");
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [ingestNotice, setIngestNotice] = useState<Notice | null>(null);
  const [libraryNotice, setLibraryNotice] = useState<Notice | null>(null);
  const [savedSentenceNotice, setSavedSentenceNotice] = useState<Notice | null>(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(true);
  const [isCheckingKey, setIsCheckingKey] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImportingVideo, setIsImportingVideo] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadInputKey, setUploadInputKey] = useState(0);
  const [generatingDocumentId, setGeneratingDocumentId] = useState<string | null>(
    null,
  );
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);
  const [deletingSavedSentenceId, setDeletingSavedSentenceId] = useState<string | null>(
    null,
  );
  const [playingSavedSentenceId, setPlayingSavedSentenceId] = useState<string | null>(
    null,
  );
  const [showSavedSentenceTranslations, setShowSavedSentenceTranslations] = useState(true);

  async function refreshHubData(): Promise<void> {
    const [
      storedDocuments,
      storedSavedSentences,
      totalDue,
      totalFlashcards,
      currentWeeklyStats,
    ] = await Promise.all([
      getDocuments(),
      getSavedSentenceFlashcards(),
      getDueFlashcardCount(),
      getFlashcardCount(),
      getWeeklyStats(),
    ]);

    setDocuments(storedDocuments);
    setSavedSentences(storedSavedSentences);
    setDueReviewCount(totalDue);
    setFlashcardCount(totalFlashcards);
    setWeeklyStats(currentWeeklyStats);
  }

  useEffect(() => {
    let isActive = true;

    void (async () => {
      try {
        const [
          storedDocuments,
          storedSavedSentences,
          totalDue,
          totalFlashcards,
          apiKeyStatus,
          currentWeeklyStats,
        ] = await Promise.all([
          getDocuments(),
          getSavedSentenceFlashcards(),
          getDueFlashcardCount(),
          getFlashcardCount(),
          getApiKeyStatus(),
          getWeeklyStats(),
        ]);

        if (!isActive) {
          return;
        }

        setDocuments(storedDocuments);
        setSavedSentences(storedSavedSentences);
        setDueReviewCount(totalDue);
        setFlashcardCount(totalFlashcards);
        setHasSavedKey(apiKeyStatus.hasApiKey);
        setWeeklyStats(currentWeeklyStats);
      } catch (error) {
        if (isActive) {
          setDashboardError(getErrorMessage(error));
        }
      } finally {
        if (isActive) {
          setIsLoadingDashboard(false);
          setIsCheckingKey(false);
        }
      }
    })();

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      savedSentenceAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    function syncWorkspaceSectionFromHash() {
      setWorkspaceSection(getWorkspaceSectionFromHash(window.location.hash));
    }

    function handleWorkspaceSectionEvent(event: Event) {
      const customEvent = event as CustomEvent<{ section?: WorkspaceSection }>;
      const nextSection = customEvent.detail?.section;

      if (!nextSection) {
        syncWorkspaceSectionFromHash();
        return;
      }

      setWorkspaceSection(nextSection);
    }

    syncWorkspaceSectionFromHash();
    window.addEventListener("hashchange", syncWorkspaceSectionFromHash);
    window.addEventListener("popstate", syncWorkspaceSectionFromHash);
    window.addEventListener(
      "lumina:workspace-section",
      handleWorkspaceSectionEvent as EventListener,
    );

    return () => {
      window.removeEventListener("hashchange", syncWorkspaceSectionFromHash);
      window.removeEventListener("popstate", syncWorkspaceSectionFromHash);
      window.removeEventListener(
        "lumina:workspace-section",
        handleWorkspaceSectionEvent as EventListener,
      );
    };
  }, []);

  async function handleProcessText(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIngestNotice(null);
    setLibraryNotice(null);
    setSavedSentenceNotice(null);
    setIsProcessing(true);

    try {
      const result = await ingestEnglishText(textToProcess);
      await refreshHubData();
      setTextToProcess("");
      const successText =
        result.audioStatus === "ready"
          ? `Created a new reading set with ${result.sentenceCount} aligned sentence${result.sentenceCount === 1 ? "" : "s"}, and high-quality German audio is already ready.`
          : result.audioStatus === "partial"
            ? `Created a new reading set with ${result.sentenceCount} aligned sentence${result.sentenceCount === 1 ? "" : "s"}. German audio is already ready for ${result.audioReadyCount}/${result.sentenceCount} line${result.audioReadyCount === 1 ? "" : "s"}, and the rest will finish automatically when you open it.`
            : `Created a new reading set with ${result.sentenceCount} aligned sentence${result.sentenceCount === 1 ? "" : "s"}. German audio will prepare automatically when you open it.`;
      setLibraryNotice({
        tone: "success",
        text: successText,
      });
      handleOpenWorkspaceSection("library");
    } catch (error) {
      setIngestNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleImportYouTube(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setIngestNotice(null);
    setLibraryNotice(null);
    setSavedSentenceNotice(null);
    setIsImportingVideo(true);

    try {
      const result = await ingestYouTubeVideo(youtubeUrl);
      await refreshHubData();
      setYoutubeUrl("");
      setLibraryNotice({
        tone: "success",
        text: `Imported video ${result.videoId} with ${result.sentenceCount} synced transcript chunk${result.sentenceCount === 1 ? "" : "s"}.`,
      });
      handleOpenWorkspaceSection("library");
    } catch (error) {
      setIngestNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setIsImportingVideo(false);
    }
  }

  async function handleUploadFile(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setIngestNotice(null);
    setLibraryNotice(null);
    setSavedSentenceNotice(null);
    setIsUploadingFile(true);

    try {
      const formData = new FormData(event.currentTarget);
      const uploadedFile = formData.get("file");

      if (!(uploadedFile instanceof File) || uploadedFile.size === 0) {
        throw new Error("Please choose an audio or video file to upload.");
      }

      if (!isWithinWhisperUploadLimit(uploadedFile.size)) {
        throw new Error(
          `This file is ${formatMediaFileSize(uploadedFile.size)}. OpenAI Whisper currently accepts files up to ${maxWhisperUploadSizeLabel} per upload, so please choose a smaller file for now.`,
        );
      }

      const fileExtension = resolveUploadFileExtension(
        uploadedFile.name,
        uploadedFile.type,
      );

      if (!fileExtension) {
        throw new Error("Could not determine a valid file extension for the upload.");
      }

      const blob = await upload(
        `uploads/${crypto.randomUUID()}${fileExtension}`,
        uploadedFile,
        {
          access: "public",
          handleUploadUrl: "/api/uploads",
          multipart: true,
        },
      );

      const result = await transcribeAndProcess({
        blobUrl: blob.url,
        fileName: uploadedFile.name,
        mimeType: uploadedFile.type,
        size: uploadedFile.size,
      });
      await refreshHubData();
      setSelectedUploadFileName("");
      setUploadInputKey((currentKey) => currentKey + 1);
      setLibraryNotice({
        tone: "success",
        text: `Uploaded "${result.title}" with ${result.sentenceCount} synced transcript chunk${result.sentenceCount === 1 ? "" : "s"}.`,
      });
      handleOpenWorkspaceSection("library");
    } catch (error) {
      setIngestNotice({
        tone: "error",
        text: getUploadErrorMessage(error),
      });
    } finally {
      setIsUploadingFile(false);
    }
  }

  async function handleGenerateAudio(documentId: string): Promise<void> {
    setLibraryNotice(null);
    setSavedSentenceNotice(null);
    setGeneratingDocumentId(documentId);

    try {
      const result = await generateAudioForDocument(documentId);
      await refreshHubData();

      setLibraryNotice({
        tone: "success",
        text:
          result.generatedCount === 0
            ? `All ${result.totalCount} audio tracks were already cached for "${result.documentTitle}".`
            : `Saved ${result.generatedCount} audio file${result.generatedCount === 1 ? "" : "s"} for "${result.documentTitle}".`,
      });
    } catch (error) {
      setLibraryNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setGeneratingDocumentId(null);
    }
  }

  async function handleDeleteDocument(document: LibraryDocumentRecord): Promise<void> {
    const confirmed = window.confirm(
      `Remove "${document.title}" from your library? This will delete the reading set and its generated audio files.`,
    );

    if (!confirmed) {
      return;
    }

    setIngestNotice(null);
    setLibraryNotice(null);
    setSavedSentenceNotice(null);
    setDeletingDocumentId(document.id);

    try {
      const result = await deleteDocument(document.id);
      await refreshHubData();

      setLibraryNotice({
        tone: "success",
        text:
          result.deletedAudioFileCount > 0
            ? `Removed "${document.title}" and deleted ${result.deletedAudioFileCount} generated audio file${result.deletedAudioFileCount === 1 ? "" : "s"}.`
            : `Removed "${document.title}" from your library.`,
      });
    } catch (error) {
      setLibraryNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setDeletingDocumentId(null);
    }
  }

  async function handlePlaySavedSentence(
    sentence: SavedSentenceRecord,
  ): Promise<void> {
    setSavedSentenceNotice(null);
    setPlayingSavedSentenceId(sentence.id);

    try {
      savedSentenceAudioRef.current?.pause();
      const audioDataUrl = await generateQuickAudio(
        sentence.frontText,
        getSavedSentenceLanguage(sentence.frontLanguage),
      );
      const audio = new Audio(audioDataUrl);
      savedSentenceAudioRef.current = audio;
      await audio.play();
    } catch (error) {
      setSavedSentenceNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setPlayingSavedSentenceId(null);
    }
  }

  async function handleDeleteSavedSentence(
    sentence: SavedSentenceRecord,
  ): Promise<void> {
    const confirmed = window.confirm(
      `Remove "${sentence.frontText}" from Saved Sentences?`,
    );

    if (!confirmed) {
      return;
    }

    setSavedSentenceNotice(null);
    setDeletingSavedSentenceId(sentence.id);

    try {
      await deleteSavedSentence(sentence.id);
      await refreshHubData();
      setSavedSentenceNotice({
        tone: "success",
        text: "Saved sentence removed.",
      });
    } catch (error) {
      setSavedSentenceNotice({
        tone: "error",
        text: getErrorMessage(error),
      });
    } finally {
      setDeletingSavedSentenceId(null);
    }
  }

  function handleOpenWorkspaceSection(section: WorkspaceSection): void {
    setWorkspaceSection(section);

    if (typeof window === "undefined") {
      return;
    }

    if (section === "home") {
      window.location.hash = "";
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const nextHash =
      section === "saved"
        ? "saved-sentences"
        : section === "import"
          ? "import"
          : "library";

    window.location.hash = nextHash;

    window.requestAnimationFrame(() => {
      document
        .getElementById("workspace")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  const latestDocument = documents[0] ?? null;
  const latestDocumentProgress =
    latestDocument && latestDocument.sentenceCount > 0
      ? Math.round(
          (latestDocument.audioReadyCount / latestDocument.sentenceCount) * 100,
        )
      : 0;

  const practiceTitle = isLoadingDashboard
    ? "Loading practice"
    : dueReviewCount > 0
      ? `${dueReviewCount} flashcard${dueReviewCount === 1 ? "" : "s"} due`
      : "No flashcards due";

  const filteredDocuments = useMemo(() => {
    const normalizedQuery = librarySearch.trim().toLowerCase();

    if (!normalizedQuery) {
      return documents;
    }

    return documents.filter((document) =>
      [
        document.title,
        getDocumentTypeLabel(document),
        document.sourceLanguage,
        document.targetLanguage,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [documents, librarySearch]);

  const filteredSavedSentences = useMemo(() => {
    const normalizedQuery = savedSentenceSearch.trim().toLowerCase();

    if (!normalizedQuery) {
      return savedSentences;
    }

    return savedSentences.filter((sentence) =>
      [
        sentence.frontText,
        sentence.backText,
        sentence.contextSentence,
        getSavedSentenceSourceLabel(sentence),
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [savedSentenceSearch, savedSentences]);

  return (
    <main className="bg-[#f3f0e3] px-6 py-10 text-[#3a3a3a]">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10">
        {dashboardError ? (
          <p className="rounded-xl bg-[#f8e4e4] px-4 py-3 text-sm text-[#9b3f3f]">
            {dashboardError}
          </p>
        ) : null}

        {workspaceSection === "home" ? (
          <>
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
              <section>
                <h2 className="text-center text-2xl font-semibold text-[#3a3a3a]">
                  Continue Reading
                </h2>

                {isLoadingDashboard ? (
                  <div className="mt-6 rounded-xl border border-[#e5e0d2] bg-white p-6 shadow-sm">
                    <p className="text-center text-sm text-[#7a7a7a]">
                      Loading your latest reading set...
                    </p>
                  </div>
                ) : latestDocument ? (
                  <Link
                    href={`/document/${latestDocument.id}`}
                    className="mt-6 flex items-center gap-5 rounded-xl border border-[#e5e0d2] bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-[#f6d25b] text-center text-sm font-semibold text-[#7a5a00]">
                      {getDocumentCardBadge(latestDocument)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-lg font-semibold text-[#3a3a3a]">
                            {latestDocument.title}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 text-[#8a8a8a]">
                          <span className="text-sm font-semibold">
                            {latestDocument.sentenceCount}
                          </span>
                          <QueueIcon className="h-4 w-4" />
                        </div>
                      </div>

                      <div className="mt-2 text-sm text-[#7a7a7a]">
                        {latestDocument.sourceLanguage} to {latestDocument.targetLanguage}, added{" "}
                        {formatCreatedAt(latestDocument.createdAt)}
                      </div>

                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#f4ebd4]">
                        <div
                          className="h-full bg-[#f6d25b]"
                          style={{
                            width: `${latestDocumentProgress}%`,
                          }}
                        />
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3 text-sm text-[#7a7a7a]">
                        <span>
                          Audio ready for {latestDocument.audioReadyCount}/
                          {latestDocument.sentenceCount} lines
                        </span>
                        <span className="font-semibold text-[#1f7bb4]">
                          Read & Listen →
                        </span>
                      </div>
                    </div>
                  </Link>
                ) : (
                  <div className="mt-6 rounded-xl border border-[#e5e0d2] bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-lg bg-[#f6d25b] text-sm font-semibold text-[#7a5a00]">
                      New
                    </div>
                    <p className="mt-5 text-lg font-semibold text-[#3a3a3a]">
                      Your library is still empty
                    </p>
                    <p className="mt-2 text-sm text-[#7a7a7a]">
                      Import a passage or YouTube transcript and it will appear here as your next
                      reading session.
                    </p>
                  </div>
                )}

                <div className="mt-6 text-center text-[#1f7bb4] underline decoration-[1.5px] underline-offset-4">
                  {latestDocument ? (
                    <Link href={`/document/${latestDocument.id}`}>Open latest reader →</Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        handleOpenWorkspaceSection("import");
                      }}
                    >
                      Create your first reading set →
                    </button>
                  )}
                </div>
              </section>

              <section>
                <h2 className="text-center text-2xl font-semibold text-[#3a3a3a]">
                  Practice
                </h2>

                <Link
                  href="/review"
                  className="mt-6 flex items-center justify-between gap-4 rounded-xl bg-[#4b9bd1] p-6 text-white transition hover:-translate-y-0.5 hover:bg-[#448fc2]"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-[#3a86b9]">
                      <BunnyIcon className="h-10 w-10" />
                    </div>

                    <div>
                      <div className="text-xl font-semibold">Review Flashcards</div>
                      <div className="mt-1 text-sm text-white/85">{practiceTitle}</div>
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-2 rounded-full bg-white/16 px-4 py-2 text-sm font-semibold">
                    Start
                    <PlayIcon className="h-3.5 w-3.5" />
                  </div>
                </Link>
              </section>
            </div>

            <WeeklyProgress stats={weeklyStats} isLoading={isLoadingDashboard} />
          </>
        ) : null}

        {workspaceSection !== "home" ? (
          <section
            id="workspace"
            className={`scroll-mt-40 overflow-hidden p-8 sm:p-10 ${
              workspaceSection === "import"
                ? "rounded-[28px] border border-[#e5e0d2] bg-white shadow-sm"
                : "relative rounded-[32px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f1f7f3_100%)] shadow-[0_36px_80px_-46px_rgba(35,78,61,0.24)]"
            }`}
          >
            {workspaceSection !== "import" ? (
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute top-0 left-[8%] h-44 w-44 rounded-full bg-[#dcebe3]/70 blur-3xl" />
                <div className="absolute right-[-3rem] bottom-[-2rem] h-52 w-52 rounded-full bg-[#e8eef4]/70 blur-3xl" />
              </div>
            ) : null}

            {workspaceSection === "import" ? null : (
              <div className="relative max-w-2xl">
                <p className="text-sm font-semibold uppercase tracking-[0.26em] text-stone-500">
                  {workspaceSection === "library"
                    ? "Library"
                    : "Saved Sentences"}
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-stone-900 sm:text-4xl">
                  {workspaceSection === "library"
                    ? "A quieter place for everything you imported"
                    : "Your saved sentence shelf"}
                </h2>
              </div>
            )}

            {workspaceSection === "import" ? (
            <div className="mt-8">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex gap-2 rounded-full bg-[#e6efe8] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIngestMode("text");
                      setIngestNotice(null);
                    }}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                      ingestMode === "text"
                        ? "bg-white text-[#1a1a1a] shadow-sm"
                        : "text-[#2e6f58] hover:text-[#1a1a1a]"
                    }`}
                  >
                    Text
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIngestMode("youtube");
                      setIngestNotice(null);
                    }}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                      ingestMode === "youtube"
                        ? "bg-white text-[#1a1a1a] shadow-sm"
                        : "text-[#2e6f58] hover:text-[#1a1a1a]"
                    }`}
                  >
                    YouTube
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIngestMode("upload");
                      setIngestNotice(null);
                    }}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                      ingestMode === "upload"
                        ? "bg-white text-[#1a1a1a] shadow-sm"
                        : "text-[#2e6f58] hover:text-[#1a1a1a]"
                    }`}
                  >
                    Upload File
                  </button>
                </div>
              </div>

              {ingestMode === "text" ? (
                <form className="mt-8 space-y-4" onSubmit={handleProcessText}>
                  <div className="rounded-2xl bg-[#f8f5ea] p-5">
                    <textarea
                      value={textToProcess}
                      onChange={(event) => setTextToProcess(event.target.value)}
                      placeholder="Paste an article, dialogue, or passage you want to understand more deeply..."
                      className="min-h-52 w-full resize-none bg-transparent text-base leading-relaxed text-[#3a3a3a] outline-none placeholder:text-[#a29a88]"
                    />
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm leading-relaxed text-[#7a7a7a]">
                      The text is translated into natural German, split into aligned reading
                      sentences, and prepared with German audio automatically.
                    </p>
                    <button
                      type="submit"
                      disabled={isProcessing || (!hasSavedKey && !isCheckingKey)}
                      className="inline-flex items-center justify-center rounded-md bg-[#3b8f70] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#337b61] disabled:cursor-not-allowed disabled:bg-[#8dc3ae]"
                    >
                      {isProcessing ? "Importing..." : "Create Reading Set"}
                    </button>
                  </div>
                </form>
              ) : ingestMode === "youtube" ? (
                <form className="mt-8 space-y-4" onSubmit={handleImportYouTube}>
                  <div className="rounded-2xl bg-[#f8f5ea] px-5 py-4">
                    <input
                      type="url"
                      value={youtubeUrl}
                      onChange={(event) => setYoutubeUrl(event.target.value)}
                      placeholder="Paste a YouTube URL with captions..."
                      className="w-full bg-transparent text-base leading-relaxed text-[#3a3a3a] outline-none placeholder:text-[#a29a88]"
                    />
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm leading-relaxed text-[#7a7a7a]">
                      Captions are grouped into readable chunks, translated, and saved with timing
                      for synced study.
                    </p>
                    <button
                      type="submit"
                      disabled={isImportingVideo || (!hasSavedKey && !isCheckingKey)}
                      className="inline-flex items-center justify-center rounded-md bg-[#3b8f70] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#337b61] disabled:cursor-not-allowed disabled:bg-[#8dc3ae]"
                    >
                      {isImportingVideo ? "Importing..." : "Import Video"}
                    </button>
                  </div>
                </form>
              ) : (
                <form className="mt-8 space-y-4" onSubmit={handleUploadFile}>
                  <label className="relative block cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed border-stone-200 bg-white/50 p-12 text-center transition hover:border-stone-300 hover:bg-white/70">
                    <input
                      key={uploadInputKey}
                      type="file"
                      name="file"
                      accept={acceptedLocalMediaFiles}
                      onChange={(event) => {
                        setSelectedUploadFileName(event.target.files?.[0]?.name ?? "");
                      }}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    <div className="pointer-events-none space-y-3">
                      <p className="text-sm font-semibold uppercase tracking-[0.24em] text-stone-500">
                        Dropzone
                      </p>
                      <h3 className="text-2xl font-semibold tracking-tight text-[#3a3a3a]">
                        Drop a video or audio file here
                      </h3>
                      <p className="text-sm leading-relaxed text-[#7a7a7a]">
                        Supports `.mp4`, `.mp3`, `.m4a`, `.wav`, `.webm`, `.ogg`, `.flac`,
                        `.mpeg`, and `.mpga`.
                      </p>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-400">
                        Current AI transcription limit: {maxWhisperUploadSizeLabel} per file
                      </p>
                      <p className="text-sm font-medium text-[#2e6f58]">
                        {selectedUploadFileName || "Click to browse from your device"}
                      </p>
                    </div>
                  </label>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm leading-relaxed text-[#7a7a7a]">
                      Whisper creates timestamped transcript segments, then AI aligns them into the
                      same German and English synced reader layout as YouTube.
                    </p>
                    <button
                      type="submit"
                      disabled={
                        isUploadingFile ||
                        !selectedUploadFileName ||
                        (!hasSavedKey && !isCheckingKey)
                      }
                      className="inline-flex items-center justify-center rounded-md bg-[#3b8f70] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#337b61] disabled:cursor-not-allowed disabled:bg-[#8dc3ae]"
                    >
                      {isUploadingFile ? "Transcribing with AI..." : "Upload File"}
                    </button>
                  </div>
                </form>
              )}

              {!hasSavedKey && !isCheckingKey ? (
                <p className="mt-5 rounded-xl bg-[#f8f5ea] px-4 py-3 text-sm leading-relaxed text-[#6f695a]">
                  Add your OpenAI API key in{" "}
                  <Link
                    href="/settings"
                    className="font-semibold text-[#1f7bb4] hover:text-[#186695]"
                  >
                    Settings
                  </Link>{" "}
                  before importing new material.
                </p>
              ) : null}

              {ingestNotice ? (
                <p
                  className={`mt-5 rounded-xl px-4 py-3 text-sm ${getNoticeClasses(ingestNotice.tone)}`}
                >
                  {ingestNotice.text}
                </p>
              ) : null}
            </div>
            ) : workspaceSection === "library" ? (
            <div className="relative mt-8 space-y-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full border border-white/80 bg-white/75 px-4 py-2 text-sm font-medium text-stone-600 shadow-[0_18px_38px_-28px_rgba(41,37,36,0.35)] backdrop-blur">
                    {isLoadingDashboard
                      ? "Loading..."
                      : `${documents.length} item${documents.length === 1 ? "" : "s"}`}
                  </span>
                  <Link
                    href="/review"
                    className="inline-flex items-center gap-2 rounded-full border border-[#dbe8df] bg-white/85 px-4 py-2 text-sm font-medium text-[#3f6d5c] shadow-[0_18px_38px_-28px_rgba(35,78,61,0.28)] transition hover:-translate-y-0.5 hover:text-[#214c3c]"
                  >
                    Review
                    <ArrowUpRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              <label className="relative block">
                <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={librarySearch}
                  onChange={(event) => setLibrarySearch(event.target.value)}
                  placeholder="Search by title, type, or language"
                  className="w-full rounded-full border border-white/80 bg-white/80 py-4 pl-12 pr-4 text-sm text-stone-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] outline-none transition placeholder:text-stone-400 focus:border-[#dbe8df] focus:bg-white"
                />
              </label>

              {libraryNotice ? (
                <p
                  className={`rounded-2xl px-4 py-3 text-sm shadow-[0_18px_38px_-28px_rgba(41,37,36,0.18)] ${getNoticeClasses(libraryNotice.tone)}`}
                >
                  {libraryNotice.text}
                </p>
              ) : null}

              {isLoadingDashboard ? (
                <div className="rounded-[28px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f3f8f5_100%)] px-8 py-14 text-center text-sm text-stone-500 shadow-[0_26px_56px_-40px_rgba(35,78,61,0.24)]">
                  Loading your library...
                </div>
              ) : filteredDocuments.length === 0 ? (
                <div className="rounded-[28px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f3f8f5_100%)] px-8 py-14 text-center shadow-[0_26px_56px_-40px_rgba(35,78,61,0.24)]">
                  <p className="text-xl font-semibold tracking-[-0.02em] text-stone-900">
                    {documents.length === 0
                      ? "Nothing has been imported yet"
                      : "No library item matches your search"}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-stone-500">
                    {documents.length === 0
                      ? "Switch to Import and create your first reading set."
                      : "Try another title or clear the search field."}
                  </p>
                </div>
              ) : (
                <div className="grid gap-5 xl:grid-cols-2">
                  {filteredDocuments.map((document) => {
                    const palette = getLibraryPalette(document);
                    const isGenerating = generatingDocumentId === document.id;
                    const isDeleting = deletingDocumentId === document.id;
                    const allAudioReady =
                      document.sentenceCount > 0 &&
                      document.audioReadyCount === document.sentenceCount;
                    const audioProgress =
                      document.sentenceCount > 0
                        ? Math.round(
                            (document.audioReadyCount / document.sentenceCount) * 100,
                          )
                        : 0;

                    return (
                      <article
                        key={document.id}
                        className={`group rounded-[28px] border p-6 transition duration-200 hover:-translate-y-0.5 ${palette.surface}`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] ${palette.chip}`}
                              >
                                {getDocumentTypeLabel(document)}
                              </span>
                              <span className="rounded-full border border-white/80 bg-white/75 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">
                                {document.sourceLanguage} / {document.targetLanguage}
                              </span>
                            </div>

                            <h4 className="mt-4 text-2xl font-semibold tracking-[-0.03em] text-stone-900">
                              {getLibraryDisplayTitle(document)}
                            </h4>
                            <p className="mt-3 text-sm leading-relaxed text-stone-500">
                              {formatWordCount(document.wordCount)} words · Added{" "}
                              {formatCreatedAt(document.createdAt)}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`inline-flex min-w-[3rem] items-center justify-center rounded-full px-3 py-1.5 text-sm font-semibold text-white shadow-[0_18px_38px_-28px_rgba(41,37,36,0.28)] ${palette.accent}`}
                            >
                              {document.sentenceCount}
                            </span>

                            <button
                              type="button"
                              onClick={() => {
                                void handleDeleteDocument(document);
                              }}
                              disabled={isDeleting || isGenerating}
                              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/85 bg-white/80 text-stone-500 shadow-[0_18px_38px_-28px_rgba(41,37,36,0.24)] transition hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={isDeleting ? "Removing document" : "Remove document"}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/80">
                          <div
                            className={`h-full rounded-full ${palette.accent}`}
                            style={{
                              width: `${audioProgress}%`,
                            }}
                          />
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void handleGenerateAudio(document.id);
                            }}
                            disabled={isGenerating || isDeleting}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/80 bg-white/80 text-[#3f6d5c] shadow-[0_18px_38px_-28px_rgba(35,78,61,0.24)] transition hover:text-[#214c3c] disabled:cursor-not-allowed disabled:opacity-50"
                            aria-label={
                              isGenerating
                                ? "Preparing document sound"
                                : allAudioReady
                                  ? "Document sound prepared"
                                  : "Prepare document sound"
                            }
                          >
                            <AudioIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-6 flex items-center justify-between gap-3">
                          <span className="text-sm font-medium text-stone-500 opacity-0 transition duration-200 group-hover:opacity-100">
                            Read & Listen
                          </span>

                          <Link
                            href={`/document/${document.id}`}
                            className="inline-flex h-11 items-center gap-2 rounded-full border border-[#365f53] bg-[#365f53] px-4 text-sm font-medium text-white transition hover:bg-[#2f544a]"
                          >
                            Open
                            <ArrowUpRightIcon className="h-4 w-4" />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
            ) : (
            <div className="relative mt-8 space-y-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSavedSentenceTranslations((currentValue) => !currentValue);
                    }}
                    className={`inline-flex items-center rounded-full border px-4 py-2 text-sm font-medium shadow-[0_18px_38px_-28px_rgba(41,37,36,0.28)] transition ${
                      showSavedSentenceTranslations
                        ? "border-[#dbe8df] bg-[#edf7f2] text-emerald-700"
                        : "border-white/80 bg-white/75 text-stone-600"
                    }`}
                  >
                    {showSavedSentenceTranslations
                      ? "Hide English Translation"
                      : "Show English Translation"}
                  </button>

                  <span className="rounded-full border border-white/80 bg-white/75 px-4 py-2 text-sm font-medium text-stone-600 shadow-[0_18px_38px_-28px_rgba(41,37,36,0.35)] backdrop-blur">
                    {isLoadingDashboard
                      ? "Loading..."
                      : `${savedSentences.length} saved sentence${savedSentences.length === 1 ? "" : "s"}`}
                  </span>
                </div>
              </div>

              <label className="relative block">
                <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={savedSentenceSearch}
                  onChange={(event) => setSavedSentenceSearch(event.target.value)}
                  placeholder="Search by sentence, translation, or source"
                  className="w-full rounded-full border border-white/80 bg-white/80 py-4 pl-12 pr-4 text-sm text-stone-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] outline-none transition placeholder:text-stone-400 focus:border-[#dbe8df] focus:bg-white"
                />
              </label>

              {savedSentenceNotice ? (
                <p
                  className={`rounded-2xl px-4 py-3 text-sm shadow-[0_18px_38px_-28px_rgba(41,37,36,0.18)] ${getNoticeClasses(savedSentenceNotice.tone)}`}
                >
                  {savedSentenceNotice.text}
                </p>
              ) : null}

              {isLoadingDashboard ? (
                <div className="rounded-[28px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f3f8f5_100%)] px-8 py-14 text-center text-sm text-stone-500 shadow-[0_26px_56px_-40px_rgba(35,78,61,0.24)]">
                  Loading your saved sentences...
                </div>
              ) : filteredSavedSentences.length === 0 ? (
                <div className="rounded-[28px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f3f8f5_100%)] px-8 py-14 text-center shadow-[0_26px_56px_-40px_rgba(35,78,61,0.24)]">
                  <p className="text-xl font-semibold tracking-[-0.02em] text-stone-900">
                    {savedSentences.length === 0
                      ? "No saved sentences yet"
                      : "No saved sentence matches your search"}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-stone-500">
                    {savedSentences.length === 0
                      ? "Open a synced transcript and use Save Sentence to build this list."
                      : "Try another search term or clear the search field."}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredSavedSentences.map((sentence) => {
                    const isPlayingSentence = playingSavedSentenceId === sentence.id;
                    const isDeletingSentence = deletingSavedSentenceId === sentence.id;
                    const sourceTitle = getSavedSentenceSourceLabel(sentence);
                    const sourceDocumentId = sentence.sourceDocumentId?.trim() ?? "";
                    const canOpenSource = Boolean(sourceDocumentId);

                    return (
                      <article
                        key={sentence.id}
                        className="rounded-[28px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f2f7f4_100%)] p-6 shadow-[0_26px_56px_-40px_rgba(35,78,61,0.24)]"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="mt-3 text-lg font-semibold leading-relaxed text-stone-900 sm:text-xl">
                              {sentence.frontText}
                            </p>
                            {showSavedSentenceTranslations ? (
                              <p className="mt-3 text-base font-medium leading-relaxed text-emerald-600 sm:text-lg">
                                {sentence.backText}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                void handlePlaySavedSentence(sentence);
                              }}
                              disabled={isPlayingSentence || isDeletingSentence}
                              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#365f53] bg-[#365f53] text-white shadow-[0_20px_44px_-30px_rgba(35,78,61,0.46)] transition hover:-translate-y-0.5 hover:bg-[#2f544a] disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={isPlayingSentence ? "Playing saved sentence" : "Play saved sentence"}
                            >
                              <PlayIcon className="h-4.5 w-4.5" />
                            </button>

                            {canOpenSource ? (
                              <Link
                                href={`/document/${sourceDocumentId}`}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/85 bg-white/85 text-stone-500 shadow-[0_18px_38px_-28px_rgba(41,37,36,0.24)] transition hover:text-stone-900"
                                aria-label="Open source document"
                              >
                                <ArrowUpRightIcon className="h-4 w-4" />
                              </Link>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => {
                                void handleDeleteSavedSentence(sentence);
                              }}
                              disabled={isDeletingSentence || isPlayingSentence}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/85 bg-white/85 text-stone-500 shadow-[0_18px_38px_-28px_rgba(41,37,36,0.24)] transition hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={isDeletingSentence ? "Removing saved sentence" : "Remove saved sentence"}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-stone-500">
                          {sourceDocumentId ? (
                            <span className="rounded-full border border-white/80 bg-white/80 px-3 py-1.5">
                              {sourceTitle}
                            </span>
                          ) : null}
                          <span className="rounded-full border border-white/80 bg-white/80 px-3 py-1.5">
                            {isPlayingSentence ? "Playing now" : "Audio ready"}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
            )}
          </section>
        ) : null}

        {workspaceSection !== "home" ? (
          <div className="rounded-xl bg-[#3c8da6] px-5 py-4 text-white shadow-sm">
            <div className="flex flex-col items-center justify-center gap-3 text-center sm:flex-row">
              <div className="flex h-5 w-5 items-center justify-center rounded-sm border border-white/70 bg-white/10">
                <Flame className="h-3.5 w-3.5 fill-white text-white" />
              </div>
              <div className="text-sm">
                {hasSavedKey
                  ? `${flashcardCount} saved flashcard${flashcardCount === 1 ? "" : "s"} and ${dueReviewCount} due right now.`
                  : "Connect your API key to start importing, translating, and generating audio from the home screen."}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
