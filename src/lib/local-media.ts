export type LocalMediaKind = "audio" | "video";

export const maxWhisperUploadSizeBytes = 25 * 1024 * 1024;
export const maxWhisperUploadSizeLabel = "25MB";

const supportedUploadExtensions = new Set([
  ".flac",
  ".m4a",
  ".mp3",
  ".mp4",
  ".mpeg",
  ".mpga",
  ".ogg",
  ".wav",
  ".webm",
]);

const videoExtensions = new Set([".mp4", ".webm"]);

const extensionByMimeType: Record<string, string> = {
  "audio/flac": ".flac",
  "audio/m4a": ".m4a",
  "audio/mp3": ".mp3",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
  "audio/webm": ".webm",
  "video/mp4": ".mp4",
  "video/ogg": ".ogg",
  "video/webm": ".webm",
};

export const acceptedLocalMediaFiles =
  ".flac,.m4a,.mp3,.mp4,.mpeg,.mpga,.ogg,.wav,.webm,audio/*,video/*";

export function isWithinWhisperUploadLimit(fileSize: number): boolean {
  return fileSize <= maxWhisperUploadSizeBytes;
}

export function formatMediaFileSize(fileSize: number): string {
  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    return "0 MB";
  }

  return `${(fileSize / (1024 * 1024)).toFixed(1)} MB`;
}

export function getNormalizedFileExtension(fileName: string): string {
  const match = fileName.trim().toLowerCase().match(/(\.[a-z0-9]+)$/);

  return match?.[1] ?? "";
}

export function resolveUploadFileExtension(
  fileName: string,
  mimeType?: string,
): string {
  const normalizedExtension = getNormalizedFileExtension(fileName);

  if (supportedUploadExtensions.has(normalizedExtension)) {
    return normalizedExtension;
  }

  const normalizedMimeType = mimeType?.trim().toLowerCase() ?? "";

  return extensionByMimeType[normalizedMimeType] ?? "";
}

export function isSupportedLocalMediaUpload(
  fileName: string,
  mimeType?: string,
): boolean {
  return Boolean(resolveUploadFileExtension(fileName, mimeType));
}

export function getLocalMediaKind(filePath: string): LocalMediaKind {
  const extension = getNormalizedFileExtension(filePath);

  if (videoExtensions.has(extension)) {
    return "video";
  }

  return "audio";
}
