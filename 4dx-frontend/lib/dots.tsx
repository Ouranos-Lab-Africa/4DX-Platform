"use client";

import { useEffect, useRef } from "react";
import { calm } from "@/lib/motion";

export type Mood = "ready" | "busy" | "wrong" | "in";

type Dot = { x: number; y: number; word: number; tick: number; wait: number; size: number };

const DIM = 0.13;
/** Dots half inside a letter would blur its edge, so they pick a side. */
const crisp = (n: number) => {
  const t = Math.min(1, Math.max(0, (n - 0.3) / 0.35));
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** How much of each cell of the grid a drawing covers, from 0 to 1. */
function cover(cols: number, rows: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const fine = 6;
  const canvas = document.createElement("canvas");
  canvas.width = cols * fine;
  canvas.height = rows * fine;
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  draw(c, canvas.width, canvas.height);
  const pixels = c.getImageData(0, 0, canvas.width, canvas.height).data;
  return (col: number, row: number) => {
    let sum = 0;
    for (let y = 0; y < fine; y++) for (let x = 0; x < fine; x++) sum += pixels[((row * fine + y) * canvas.width + col * fine + x) * 4 + 3];
    return sum / (255 * fine * fine);
  };
}

/**
 * The picture on the sign-in pages. Every dot is a small thing; together they make the big one.
 * They light up into "4DX", swell under the mouse, and turn into a tick once someone is in.
 */
export function Dots({ mood = "ready" }: { mood?: Mood }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wake = useRef<(mood: Mood) => void>(() => {});

  useEffect(() => wake.current(mood), [mood]);

  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext("2d")!;
    const still = calm();
    let dots: Dot[] = [];
    let gap = 12;
    let width = 0;
    let height = 0;
    let frame = 0;
    let gone = false;
    let born = performance.now();
    let now: Mood = "ready";
    let since = 0;
    const mouse = { x: -999, y: -999, on: 0, want: 0 };

    const lay = () => {
      const box = canvas.getBoundingClientRect();
      width = box.width;
      height = box.height;
      if (!width || !height) return;
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * sharp;
      canvas.height = height * sharp;
      c.setTransform(sharp, 0, 0, sharp, 0, 0);
      gap = Math.max(6, Math.min(13, width / 58));
      const cols = Math.floor(width / gap);
      const rows = Math.floor(height / gap);
      const left = (width - (cols - 1) * gap) / 2;
      const top = (height - (rows - 1) * gap) / 2;
      const font = getComputedStyle(canvas).fontFamily;
      const word = cover(cols, rows, (g, w, h) => {
        g.font = `800 100px ${font}`;
        const wide = g.measureText("4DX").width;
        const size = Math.min((w * 0.86 * 100) / wide, h * 0.86);
        g.font = `800 ${size}px ${font}`;
        g.textAlign = "center";
        const m = g.measureText("4DX");
        g.fillText("4DX", w / 2, h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      });
      const tick = cover(cols, rows, (g, w, h) => {
        const s = Math.min(w, h * 1.3) * 0.3;
        g.lineWidth = s * 0.34;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        g.moveTo(w / 2 - s, h / 2 + s * 0.05);
        g.lineTo(w / 2 - s * 0.28, h / 2 + s * 0.72);
        g.lineTo(w / 2 + s, h / 2 - s * 0.68);
        g.stroke();
      });
      dots = [];
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < cols; col++) {
          // The field thins out toward its edges, so it has no hard end.
          const u = (col / (cols - 1)) * 2 - 1;
          const v = (row / (rows - 1)) * 2 - 1;
          const edge = Math.max(0, 1 - Math.pow(Math.abs(u), 5)) * Math.max(0, 1 - Math.pow(Math.abs(v), 3));
          // Light falls from the top left, so the letters have a lit side and a shaded one.
          const light = 0.62 + 0.38 * Math.min(1, Math.max(0, 0.5 - (u * 0.32 + v * 0.75)));
          const stray = Math.abs(Math.sin(col * 127.1 + row * 311.7) * 43758.5453) % 1;
          dots.push({ x: left + col * gap, y: top + row * gap, word: crisp(word(col, row)) * light, tick: crisp(tick(col, row)), wait: (1 - (v + 1) / 2) * 500 + ((u + 1) / 2) * 700 + stray * 420, size: edge });
        }
    };

    const paint = (t: number) => {
      frame = 0;
      if (gone) return;
      mouse.on += (mouse.want - mouse.on) * 0.14;
      const age = still ? 9999 : t - born;
      const into = still ? 9999 : t - since;
      const reach = Math.max(90, gap * 11);
      c.clearRect(0, 0, width, height);
      c.fillStyle = "#f5f5f3";
      for (const d of dots) {
        let lit = d.word * ease((age - 250 - d.wait) / 500);
        if (now === "in") {
          const turn = ease((into - d.wait * 0.25) / 380);
          lit = lit * (1 - turn) + d.tick * turn;
        } else if (now === "wrong") {
          lit *= 1 - 0.75 * Math.sin(Math.PI * Math.min(1, into / 520));
        } else if (now === "busy" && !still) {
          const wave = Math.sin(into / 260 - (d.x / width) * 6);
          lit *= 0.72 + 0.28 * wave;
        }
        let near = 0;
        if (mouse.on > 0.01) {
          const far = Math.hypot(d.x - mouse.x, d.y - mouse.y);
          if (far < reach) near = mouse.on * Math.pow(1 - far / reach, 2);
        }
        const dim = DIM + near * 0.3;
        c.globalAlpha = Math.min(1, dim * d.size + lit * 0.95 + near * lit * 0.2);
        const r = gap * (0.085 + 0.33 * lit + near * (0.1 + lit * 0.08));
        c.beginPath();
        c.arc(d.x, d.y, r, 0, 7);
        c.fill();
      }
      const moving = Math.abs(mouse.want - mouse.on) > 0.01 || age < 2600 || (now === "busy" && !still) || (now !== "ready" && into < 900);
      if (moving) ask();
    };
    const ask = () => {
      if (!frame && !gone) frame = requestAnimationFrame(paint);
    };

    wake.current = (next) => {
      if (next === now) return;
      now = next;
      since = performance.now();
      ask();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || still) return;
      const box = canvas.getBoundingClientRect();
      mouse.x = e.clientX - box.left;
      mouse.y = e.clientY - box.top;
      mouse.want = mouse.x > -60 && mouse.y > -60 && mouse.x < box.width + 60 && mouse.y < box.height + 60 ? 1 : 0;
      ask();
    };
    const leave = () => {
      mouse.want = 0;
      ask();
    };
    const resize = new ResizeObserver(() => {
      lay();
      ask();
    });
    // The letters are drawn with the app's own font, so wait for it.
    document.fonts.load(`800 100px ${getComputedStyle(canvas).fontFamily}`, "4DX").finally(() => {
      if (gone) return;
      born = performance.now();
      resize.observe(canvas);
    });
    window.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} className="dots" role="img" aria-label="4DX" />;
}
