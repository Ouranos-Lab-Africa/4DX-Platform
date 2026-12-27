"use client";

import { useEffect, useId, useState } from "react";
import { calm } from "@/lib/motion";
import { cn } from "@/lib/ui";

const BRANCHES = 12;
/* Done before today. Each task is one more branch, so the goal goes up by one with each tick. */
const BEFORE = 8;
const TASKS = ["Connect the Ikeja branch", "Connect the Lekki branch", "Connect the Yaba branch"];

/** What 4DX does, in one picture: a small task gets ticked, and the big goal moves. */
function GoalInMotion() {
  // Even steps show the next task, odd steps tick it.
  const last = TASKS.length * 2 - 1;
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= last) return;
    const t = setTimeout(() => setStep(calm() ? last : step + 1), calm() ? 0 : step % 2 ? 1300 : 900);
    return () => clearTimeout(t);
  }, [step, last]);
  const task = Math.floor(step / 2);
  const ticked = step % 2 === 1;
  const done = BEFORE + task + (ticked ? 1 : 0);
  return (
    <div className="moving" aria-hidden="true">
      <p key={task} className="moving-task" data-done={ticked || undefined}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" />
          <path d="m7.5 12.4 3 3 6-6.6" pathLength="1" />
        </svg>
        {TASKS[task]}
      </p>
      <div className="moving-bar">
        {Array.from({ length: BRANCHES }, (_, i) => (
          <i key={i} data-on={i < done || undefined} />
        ))}
      </div>
      <p className="moving-goal">
        <span>Goal: connect all {BRANCHES} branches</span>
        <span>
          {done} of {BRANCHES}
        </span>
      </p>
    </div>
  );
}

/** The frame around signing in, signing up and choosing a password. */
export function AuthFrame({ title, subtitle, children, foot }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-story">
        <p className="auth-mark">4DX</p>
        <p className="auth-line">
          Big goals, <span>one small task at a time</span>
        </p>
        <GoalInMotion />
      </section>
      <section className="auth-side">
        <div className="auth-form">
          <h1>{title}</h1>
          {subtitle && <p className="auth-sub">{subtitle}</p>}
          {children}
          {foot && <p className="auth-foot">{foot}</p>}
        </div>
      </section>
    </main>
  );
}

export function AuthField({ label, type = "text", aside, ...input }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; aside?: React.ReactNode }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = type === "password";
  return (
    <div className="auth-field">
      <div className="auth-label">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div className="auth-input">
        <input {...input} id={id} type={secret && shown ? "text" : type} className={secret ? "has-eye" : undefined} />
        {secret && (
          <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {!shown && <path d="M4 4l16 16" />}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

export function AuthNote({ tone = "plain", children }: { tone?: "plain" | "bad" | "good"; children: React.ReactNode }) {
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cn("auth-note", tone === "bad" && "is-bad", tone === "good" && "is-good")}>
      {children}
    </div>
  );
}
