"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { create } from "zustand";
import type { Me } from "../types";
import { useMe } from "../app-state";
import { Grow } from "../motion";
import { Button, Icon, IconButton } from "../ui";
import { openIntro } from "./intro";
import { PATHS, roleOf, type LessonKey } from "./lessons";
import { openPractice } from "./practice";

/** The two-minute film: what 4DX is. When it ends, practice begins. */
const useFilm = create<{ open: boolean; then?: LessonKey }>(() => ({ open: false }));
/** `then` is the lesson that follows. Left out, it's the first one for that person. */
export const openFilm = (then?: LessonKey) => useFilm.setState({ open: true, then });

const keyOf = (me: Me) => `4dx.film.${me.id}`;
export const sawFilm = (me: Me) => {
  try {
    // Someone who closed “New here?” before there was a film doesn't need it opened for them.
    return localStorage.getItem(keyOf(me)) === "1" || localStorage.getItem(`4dx.welcomed.${me.id}`) === "1";
  } catch {
    return true;
  }
};
const markSeen = (me: Me) => {
  try {
    localStorage.setItem(keyOf(me), "1");
  } catch {}
};
/** Practice, with the film first for someone who hasn't seen it. */
export const startPractice = (me: Me, lesson: LessonKey) => (sawFilm(me) ? openPractice(lesson) : openFilm(lesson));

export function Film() {
  const { data: me } = useMe();
  const { open, then } = useFilm();
  const pathname = usePathname();
  // The first time someone opens 4DX. Not when they came to see something else, like a task in a message.
  useEffect(() => {
    if (!me || sawFilm(me) || !["/dashboard", "/dashboard/admin"].includes(pathname) || location.search) return;
    const soon = setTimeout(() => openFilm(), 700);
    return () => clearTimeout(soon);
  }, [me, pathname]);
  if (!open || !me) return null;
  return <Player me={me} then={then ?? PATHS[roleOf(me)][0]} />;
}

function Player({ me, then }: { me: Me; then: LessonKey }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [asked, setAsked] = useState(false);
  const close = () => useFilm.setState({ open: false });
  const practise = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    close();
    openPractice(then);
  };
  const play = () => {
    setAsked(true);
    // Browsers only allow sound after a press. If this one says no, the big button is there to press.
    void video.current?.play().catch(() => {});
  };

  useEffect(() => {
    markSeen(me);
    void video.current?.play().catch(() => {});
    box.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.fullscreenElement) return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [me]);

  return (
    <div className="fixed inset-0 z-[72] flex items-center justify-center bg-shade/60 p-3 sm:p-6" role="dialog" aria-modal aria-label="What is 4DX?">
      <div ref={box} tabIndex={-1} className="flex max-h-full w-full max-w-[min(64rem,calc((100dvh-11rem)*16/9))] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none">
        <Grow name="practice" />
        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <h2 className="text-base font-semibold text-zinc-900">
            What is 4DX? <span className="font-normal text-zinc-500">2 minutes</span>
          </h2>
          <IconButton icon="close" label="Close" onClick={close} />
        </div>
        <div className="relative aspect-video w-full bg-[#0b0b0d]">
          <video
            ref={video}
            className="h-full w-full"
            src="/film/what-is-4dx.mp4"
            poster="/film/what-is-4dx.jpg"
            controls={playing || asked}
            playsInline
            preload="auto"
            onPlay={() => setPlaying(true)}
            onEnded={practise}
            // No internet, or a device that can't play it: the same story to read.
            onError={() => {
              close();
              openIntro();
            }}
          >
            <track kind="captions" srcLang="en" label="English" src="/film/what-is-4dx.vtt" default />
          </video>
          {!playing && (
            <button onClick={play} aria-label="Play the video" className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#fff] text-[#18181b] shadow-xl">
                <Icon name="play_arrow" filled className="text-[52px]" />
              </span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3">
          <p className="mr-auto text-[13px] text-zinc-500">Next, you try it on a pretend screen.</p>
          <Button
            variant="ghost"
            onClick={() => {
              close();
              openIntro();
            }}
          >
            Read it instead
          </Button>
          <Button variant="primary" onClick={practise}>
            Skip to practice
          </Button>
        </div>
      </div>
    </div>
  );
}
