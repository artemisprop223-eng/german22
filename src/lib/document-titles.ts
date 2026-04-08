function normalizeSourceText(rawText: string): string {
  return rawText
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanupTitleFragment(fragment: string): string {
  return fragment
    .replace(/^[^A-Za-zÀ-ÿ0-9]+/, "")
    .replace(/[^A-Za-zÀ-ÿ0-9]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function capitalizeFirst(text: string): string {
  if (!text) {
    return text;
  }

  return text.charAt(0).toUpperCase() + text.slice(1);
}

function extractReadableFragment(rawText: string): string {
  const normalizedText = normalizeSourceText(rawText);

  if (!normalizedText) {
    return "";
  }

  const firstSentence =
    normalizedText.split(/(?<=[.!?])\s+/).find((sentence) => sentence.trim()) ??
    normalizedText;

  const sentenceWithoutEndingPunctuation = cleanupTitleFragment(
    firstSentence.replace(/[.!?…]+$/g, ""),
  );

  if (!sentenceWithoutEndingPunctuation) {
    return "";
  }

  const clauseCandidates = sentenceWithoutEndingPunctuation
    .split(/[,:;()[\]{}]| - | — /)
    .map((candidate) => cleanupTitleFragment(candidate))
    .filter(Boolean);

  const naturalClause = clauseCandidates.find((candidate) => {
    const wordCount = candidate.split(/\s+/).length;
    return wordCount >= 2 && wordCount <= 8;
  });

  const baseFragment = naturalClause || sentenceWithoutEndingPunctuation;
  const words = baseFragment.split(/\s+/);

  if (words.length <= 7) {
    return capitalizeFirst(baseFragment);
  }

  const conjunctionIndex = words.findIndex((word, index) => {
    if (index < 3 || index > 6) {
      return false;
    }

    return [
      "and",
      "or",
      "but",
      "because",
      "that",
      "which",
      "und",
      "oder",
      "aber",
      "weil",
      "dass",
    ].includes(word.toLowerCase());
  });

  const shortenedWords =
    conjunctionIndex > 0 ? words.slice(0, conjunctionIndex) : words.slice(0, 7);

  return capitalizeFirst(shortenedWords.join(" "));
}

export function createReadableDocumentTitle(
  rawText: string,
  fallbackTitle = "Untitled import",
): string {
  const fragment = extractReadableFragment(rawText);

  if (!fragment) {
    return fallbackTitle;
  }

  if (fragment.length <= 56) {
    return fragment;
  }

  return `${fragment.slice(0, 53).trimEnd()}...`;
}

export function createReadableFileTitle(
  fileName: string,
  firstChunk?: string,
): string {
  const chunkTitle = createReadableDocumentTitle(firstChunk ?? "", "");

  if (chunkTitle) {
    return chunkTitle;
  }

  const normalizedName = normalizeSourceText(fileName);

  if (!normalizedName) {
    return "Untitled upload";
  }

  if (normalizedName.length <= 56) {
    return capitalizeFirst(normalizedName);
  }

  return `${capitalizeFirst(normalizedName.slice(0, 53).trimEnd())}...`;
}
