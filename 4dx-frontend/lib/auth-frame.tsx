"use client";

import { useEffect, useId, useState } from "react";
import { Dots, type Mood } from "@/lib/dots";
import { cn } from "@/lib/ui";

/** The frame around signing in, signing up and choosing a password. */
export function AuthFrame({ title, subtitle, children, foot, mood }: { mood?: Mood; title: string; subtitle?: React.ReactNode; children?: React.ReactNode; foot?: React.ReactNode }) {
  // The bar at the top of a phone matches the page while it's up.
  useEffect(() => {
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = bar?.content;
    if (bar) bar.content = "#0a0a0a";
    return () => {
      if (bar && before) bar.content = before;
    };
  }, []);
  return (
    <main className="auth">
      <section className="auth-story">
        <Dots mood={mood} />
        <p className="auth-line">Big goals, one small task at a time</p>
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
