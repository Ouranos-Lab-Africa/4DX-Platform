"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/ui";

/* How many tasks are done by the end of each week. Three weeks are still to come. */
const DONE = [2, 3, 5, 6, 8, 10, 11, 13, 15];
const AHEAD = [17, 18, 20];
const GOAL = 20;
const COLUMN = 52;
const ROW = 20;
const BASE = GOAL * ROW + 48;

/** What 4DX is, in one picture: every week adds a few small tasks, and they climb to the goal. */
function Climb() {
  const weeks = [...DONE, ...AHEAD];
  const now = DONE.length - 1;
  const width = weeks.length * COLUMN;
  return (
    <svg className="climb" viewBox={`0 0 ${width} ${BASE}`} aria-hidden="true">
      <line x1="0" x2={width} y1="40" y2="40" className="climb-goal" />
      <text x="0" y="24" className="climb-name">Your big goal</text>
      <text x={width} y="24" textAnchor="end" className="climb-count">{`${DONE[now]} of ${GOAL} tasks done`}</text>
      {weeks.map((tasks, week) => (
        <g key={week} className="climb-week" style={{ animationDelay: `${week * 40}ms` }}>
          {Array.from({ length: tasks }, (_, task) => {
            const fresh = week === now && task >= DONE[now - 1];
            return (
              <rect
                key={task}
                x={week * COLUMN + 2}
                y={BASE - (task + 1) * ROW + 4}
                width={COLUMN - 8}
                height={ROW - 6}
                rx="4"
                className={week > now ? "climb-ahead" : fresh ? "climb-fresh" : "climb-done"}
                style={week > now || fresh ? undefined : { opacity: 0.2 + (week / now) * 0.6 }}
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}

/** The frame around signing in, signing up and choosing a password. */
export function AuthFrame({ title, subtitle, children, foot }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-story">
        <p className="auth-mark">4DX</p>
        <p className="auth-line">Big goals, finished one small task at a time</p>
        <Climb />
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
