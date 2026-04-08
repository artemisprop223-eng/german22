export function countWords(text: string): number {
  const normalizedText = text.replace(/\s+/g, " ").trim();

  if (!normalizedText) {
    return 0;
  }

  return normalizedText.split(" ").length;
}
