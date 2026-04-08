export type PlaybackTextSegment = {
  text: string;
  wordIndex: number | null;
};

const playbackSegmentPattern = /(\s+|[^\s]+)/g;

export function splitPlaybackText(text: string): PlaybackTextSegment[] {
  const segments = text.match(playbackSegmentPattern) ?? [];
  let wordIndex = 0;

  return segments.map((segment) => {
    if (!/\S/.test(segment)) {
      return {
        text: segment,
        wordIndex: null,
      };
    }

    const currentWordIndex = wordIndex;
    wordIndex += 1;

    return {
      text: segment,
      wordIndex: currentWordIndex,
    };
  });
}

export function getApproximateWordIndexForProgress(
  text: string,
  progress: number | null,
): number | null {
  if (progress === null || !Number.isFinite(progress)) {
    return null;
  }

  const wordCount = splitPlaybackText(text).filter(
    (segment) => segment.wordIndex !== null,
  ).length;

  if (wordCount === 0) {
    return null;
  }

  const normalizedProgress = Math.min(Math.max(progress, 0), 0.999999);

  return Math.min(wordCount - 1, Math.floor(normalizedProgress * wordCount));
}

export function getApproximateWordIndexForTiming(
  text: string,
  currentTime: number,
  startTime: number | null,
  duration: number | null,
): number | null {
  if (
    startTime === null ||
    duration === null ||
    !Number.isFinite(currentTime) ||
    duration <= 0
  ) {
    return null;
  }

  const effectiveDuration = Math.max(duration, 0.4);
  const progress = (currentTime - startTime) / effectiveDuration;

  if (progress < 0 || progress >= 1) {
    return null;
  }

  return getApproximateWordIndexForProgress(text, progress);
}
