import { Fragment } from "react";

import { splitPlaybackText } from "@/lib/playback-highlighting";

type PlaybackHighlightedTextProps = {
  text: string;
  activeWordClassName: string;
  activeWordIndex: number | null;
  className?: string;
};

export function PlaybackHighlightedText({
  text,
  activeWordClassName,
  activeWordIndex,
  className,
}: PlaybackHighlightedTextProps) {
  const segments = splitPlaybackText(text);

  return (
    <span className={className}>
      {segments.map((segment, index) => {
        if (segment.wordIndex === null) {
          return <Fragment key={`space-${index}`}>{segment.text}</Fragment>;
        }

        return (
          <span
            key={`word-${segment.wordIndex}-${index}`}
            className={
              segment.wordIndex === activeWordIndex
                ? activeWordClassName
                : undefined
            }
          >
            {segment.text}
          </span>
        );
      })}
    </span>
  );
}
