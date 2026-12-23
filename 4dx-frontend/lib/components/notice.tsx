"use client";

import Link from "next/link";
import { Icon } from "@/lib/ui";

/** A whole page with one message and one way on. */
export function Notice({ icon, title, body, children }: { icon: string; title: string; body: string; children?: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 p-6 text-center">
      <Icon name={icon} className="mb-3 text-[40px] text-zinc-400" />
      <h1 className="text-lg font-semibold text-zinc-900">{title}</h1>
      <p className="mt-1.5 max-w-sm text-sm text-zinc-600">{body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {children}
        <Link href="/dashboard" className="inline-flex h-10 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700">
          Go to my tasks
        </Link>
      </div>
    </main>
  );
}
