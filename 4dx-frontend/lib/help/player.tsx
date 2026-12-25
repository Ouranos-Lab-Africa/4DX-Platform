"use client";

import { useEffect, useRef, useState } from "react";
import { cn, Icon } from "../ui";

/** A short film from public/film: plays at once, with captions. `src` is the name without the ending. */
export function Player({ src, className, onEnded, onError }: { src: string; className?: string; onEnded: () => void; onError: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [asked, setAsked] = useState(false);
  // Browsers only allow sound after a press. If this one says no, the big button is there to press.
  const play = () => void video.current?.play().catch(() => {});
  useEffect(play, []);

  return (
    <div className={cn("relative aspect-video w-full overflow-hidden bg-[#0b0b0d]", className)}>
      <video
        ref={video}
        className="h-full w-full"
        src={`/film/${src}.mp4`}
        poster={`/film/${src}.jpg`}
        controls={playing || asked}
        playsInline
        preload="auto"
        onPlay={() => setPlaying(true)}
        onEnded={() => {
          if (document.fullscreenElement) void document.exitFullscreen();
          onEnded();
        }}
        onError={onError}
      >
        <track kind="captions" srcLang="en" label="English" src={`/film/${src}.vtt`} default />
      </video>
      {!playing && (
        <button
          onClick={() => {
            setAsked(true);
            play();
          }}
          aria-label="Play the video"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#fff] text-[#18181b] shadow-xl">
            <Icon name="play_arrow" filled className="text-[52px]" />
          </span>
        </button>
      )}
    </div>
  );
}
