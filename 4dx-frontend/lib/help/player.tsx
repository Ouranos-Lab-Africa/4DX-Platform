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
  // iPhones only make the video itself big, and by another name.
  const bigger = () => {
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (v?.requestFullscreen) void v.requestFullscreen().catch(() => {});
    else v?.webkitEnterFullscreen?.();
  };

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
      {(playing || asked) && (
        <button onClick={bigger} className="absolute right-3 top-3 flex items-center gap-1.5 rounded-lg bg-[#18181b]/75 px-3 py-2 text-[13px] font-medium text-[#fff] hover:bg-[#18181b]">
          <Icon name="fullscreen" className="text-[20px]" />
          Make it bigger
        </button>
      )}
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
