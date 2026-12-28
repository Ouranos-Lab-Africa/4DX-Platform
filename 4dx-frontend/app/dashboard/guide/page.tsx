"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { plain } from "@/server/find";
import { useMe } from "@/lib/app-state";
import { ALWAYS, HOWTO, IDEA, PAGES, PROBLEMS, ROLES, ROUTINE, SIGNS, WHO, WORDS, type HowTo } from "@/lib/help/guide";
import { openFilm, startPractice } from "@/lib/help/film";
import { LESSONS, MORE, PATHS, roleOf, type LessonKey, type Role } from "@/lib/help/lessons";
import { nextLesson, openPractice, useLessonsDone, watchLesson } from "@/lib/help/practice";
import { useHelpPage } from "@/lib/help/tour";
import { InstallSteps } from "@/lib/offline/ui";
import { Badge, Button, Card, cn, CountPill, EmptyState, Icon, IconButton, PageHeader, PageLoading, SectionTitle, Segmented } from "@/lib/ui";

const LINK = "text-[13px] font-medium text-zinc-900 underline underline-offset-2";
const JUMP = [
  ["practice", "Practice"],
  ["idea", "How it works"],
  ["you", "What you do"],
  ["howto", "How do I…?"],
  ["signs", "Signs and colours"],
  ["pages", "Every page"],
  ["problems", "Something is wrong"],
  ["words", "Words"],
];

function Fold({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="group px-5" open={open || undefined}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-zinc-900 [&::-webkit-details-marker]:hidden">
        {title}
        <Icon name="expand_more" className="text-[20px] text-zinc-400 group-open:rotate-180" />
      </summary>
      <div className="pb-4 text-sm leading-relaxed text-zinc-700">{children}</div>
    </details>
  );
}

function Answer({ h, mine, open }: { h: HowTo; mine: boolean; open?: boolean }) {
  return (
    <Fold title={h.q} open={open}>
      <ol className="list-decimal space-y-1.5 pl-5">
        {h.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {h.then && (
        <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-zinc-600">
          <span className="block max-w-[65ch]">
            <span className="font-medium text-zinc-900">What happens then?</span> {h.then}
          </span>
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {h.lesson && (
          <Button size="sm" icon="touch_app" onClick={() => openPractice(h.lesson!)}>
            Practice this
          </Button>
        )}
        {h.lesson && (
          <Button size="sm" icon="smart_display" onClick={() => watchLesson(h.lesson!)}>
            Watch
          </Button>
        )}
        {h.film && (
          <Button size="sm" icon="smart_display" onClick={() => openFilm()}>
            Watch the video
          </Button>
        )}
        {h.href && mine && (
          <Link href={h.href} className={LINK}>
            Take me there
          </Link>
        )}
      </div>
    </Fold>
  );
}

function Lessons({ list, done, next }: { list: LessonKey[]; done: Set<string>; next: LessonKey | null }) {
  return list.map((k, i) => (
    <div key={k} className="flex items-center gap-2 pr-4 hover:bg-zinc-50">
      <button data-lesson={k} onClick={() => openPractice(k)} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-5 text-left">
        {done.has(k) ? (
          <Icon name="check_circle" filled className="text-[24px] text-emerald-600" />
        ) : (
          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", k === next ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600")}>{i + 1}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-zinc-900">{LESSONS[k].title}</span>
          <span className="block text-[13px] text-zinc-600">{LESSONS[k].about}</span>
        </span>
      </button>
      <Button size="sm" icon="smart_display" aria-label={`Watch: ${LESSONS[k].title}`} onClick={() => watchLesson(k)}>
        Watch
      </Button>
    </div>
  ));
}

type Sign = (typeof SIGNS)[number]["items"][number]["show"];
function Drawn({ show }: { show: Sign }) {
  if ("icon" in show) return <Icon name={show.icon} filled={show.filled} className={cn("text-[24px]", show.colour)} />;
  if ("badge" in show) return <Badge tone={show.tone}>{show.badge}</Badge>;
  if ("count" in show) return <CountPill tone={show.tone}>{show.count}</CountPill>;
  return <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />;
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-zinc-100">
      {rows.map(([a, b]) => (
        <div key={a} className="grid gap-x-6 gap-y-0.5 px-5 py-3 sm:grid-cols-[11rem_1fr]">
          <dt className="text-sm font-medium text-zinc-900">{a}</dt>
          <dd className="text-sm text-zinc-600">{b}</dd>
        </div>
      ))}
    </dl>
  );
}

const has = (q: string, ...text: (string | undefined)[]) => {
  const all = plain(text.join(" "));
  return plain(q).split(" ").every((w) => all.includes(w));
};

/** Looks through the whole guide, for every role: people don't know which part holds the answer. */
function Found({ q, mine }: { q: string; mine: Role }) {
  const jobs = HOWTO.flatMap((g) => g.items).filter((h) => has(q, h.q, h.then, ...h.steps)).sort((a, b) => Number(b.for.includes(mine)) - Number(a.for.includes(mine)));
  const problems = PROBLEMS.filter((p) => has(q, p.q, p.a));
  const facts: [string, string][] = [...SIGNS.flatMap((g) => g.items).filter((s) => has(q, s.name, s.means)).map((s): [string, string] => [s.name, s.means]), ...WORDS.filter((w) => has(q, ...w))];
  if (jobs.length + problems.length + facts.length === 0)
    return (
      <Card>
        <EmptyState icon="search_off" title="Nothing found" body="Try one short word, like “late” or “password”. Or ask your Team Lead." />
      </Card>
    );
  return (
    <Card className="divide-y divide-zinc-100">
      {jobs.map((h) => (
        <Answer key={h.q} h={h} mine={h.for.includes(mine)} open={jobs.length === 1} />
      ))}
      {problems.map((p) => (
        <Fold key={p.q} title={p.q} open={jobs.length + problems.length === 1}>
          {p.a}
        </Fold>
      ))}
      {facts.length > 0 && <Rows rows={facts} />}
    </Card>
  );
}

export default function GuidePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Guide />
    </Suspense>
  );
}

function Guide() {
  useHelpPage("guide");
  const { data: me } = useMe();
  const done = useLessonsDone(me);
  const [picked, setPicked] = useState<Role | null>(null);
  // Search leads here with a question: ?q=
  const asked = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(asked);
  useEffect(() => setQ(asked), [asked]);
  if (!me) return <PageLoading />;
  const mine = roleOf(me);
  const role = picked ?? mine;
  const path = PATHS[mine];
  const next = nextLesson(me, done);
  const finished = path.filter((k) => done.has(k)).length;

  return (
    <div className="max-w-3xl">
      <PageHeader title="How 4DX works" subtitle="All you need to know, in plain words." />

      <div data-tour="guide-search" className={cn("flex h-11 max-w-full items-center gap-2 rounded-xl border border-zinc-300 bg-white pl-3 pr-1.5 transition-[width] duration-300 ease-[cubic-bezier(.2,.9,.25,1)] focus-within:w-full focus-within:border-zinc-900 motion-reduce:transition-none", q ? "w-full" : "w-46")}>
        <Icon name="search" className="text-[22px] text-zinc-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the guide" placeholder="Search the guide" className="h-full min-w-0 flex-1 bg-transparent text-sm focus:outline-none" />
        {q && <IconButton icon="close" label="Clear" onClick={() => setQ("")} />}
      </div>

      {q.trim() ? (
        <div className="mt-5">
          <Found q={q.trim()} mine={mine} />
        </div>
      ) : (
        <>
          <nav aria-label="In this guide" className="mt-3 flex flex-wrap gap-1.5">
            {JUMP.map(([id, name]) => (
              <button key={id} onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" })} className="h-8 rounded-lg bg-zinc-100 px-2.5 text-[13px] font-medium text-zinc-700 hover:bg-zinc-200">
                {name}
              </button>
            ))}
          </nav>

          <div className="mt-8 space-y-12 *:scroll-mt-16">
            <section id="practice" data-tour="guide-practice">
              <SectionTitle>Practice first</SectionTitle>
              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-4 border-b border-zinc-100 p-5">
                  <div className="min-w-56 flex-1">
                    <p className="text-sm text-zinc-700">Try each job on a pretend screen. You can&apos;t break anything. Don&apos;t want to read? Press Watch.</p>
                    <p className={cn("mt-1 text-[13px]", finished === path.length ? "font-medium text-emerald-700" : "text-zinc-500")}>{finished === path.length ? "You've done them all. Well done!" : `${finished} of ${path.length} lessons done`}</p>
                  </div>
                  <Button icon="smart_display" onClick={() => openFilm(next ?? path[0])}>
                    Watch the video
                  </Button>
                  <Button variant="primary" icon="play_arrow" onClick={() => startPractice(me, next ?? path[0])}>
                    {finished === 0 ? "Start practice" : next ? "Go on" : "Start again"}
                  </Button>
                </div>
                <div className="divide-y divide-zinc-100">
                  <Lessons list={path} done={done} next={next} />
                </div>
                <div className="border-t border-zinc-200 bg-zinc-50 px-5 py-2 text-[13px] font-medium text-zinc-600">When you want to know more</div>
                <div className="divide-y divide-zinc-100">
                  <Lessons list={MORE[mine]} done={done} next={null} />
                </div>
              </Card>
            </section>

            <section id="idea" data-tour="guide-idea">
              <SectionTitle>How it works</SectionTitle>
              <Card className="divide-y divide-zinc-100">
                {IDEA.map((s) => (
                  <div key={s.title} className="flex gap-4 px-5 py-4">
                    <Icon name={s.icon} className="mt-0.5 text-[22px] text-zinc-500" />
                    <div className="grid flex-1 gap-x-6 gap-y-1 sm:grid-cols-[1.5fr_1fr]">
                      <div>
                        <p className="text-sm font-semibold text-zinc-900">{s.title}</p>
                        <p className="text-sm text-zinc-600">{s.body}</p>
                      </div>
                      <p className="self-center text-[13px] text-zinc-500">{s.example}</p>
                    </div>
                  </div>
                ))}
              </Card>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="min-w-56 max-w-[65ch] flex-1 text-sm leading-relaxed text-zinc-600">Think of a sink full of dishes. Sort it, and wash one pile at a time. After the last pile, the sink is clear. Work is the same. So you just do your tasks. The app does the counting. Do that every week, and you reach the goal.</p>
                <Button size="sm" icon="play_arrow" onClick={() => openFilm(next ?? path[0])}>
                  Watch the video
                </Button>
              </div>
            </section>

            <section id="you" data-tour="guide-week">
              <SectionTitle>What you do</SectionTitle>
              <div className="-mx-1 mb-3 overflow-x-auto px-1 pb-1">
                <Segmented value={role} onChange={setPicked} options={ROLES} />
              </div>
              <Card className="p-5">
                <p className="text-sm font-medium text-zinc-900">
                  {ROLES.find((r) => r.value === role)!.is}
                  {role === mine && <Badge className="ml-2">This is you</Badge>}
                </p>
                <div className="mt-4 space-y-4">
                  {ROUTINE[role].map((part) => (
                    <div key={part.when}>
                      <p className="text-[13px] font-semibold text-zinc-900">{part.when}</p>
                      <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-zinc-700">
                        {part.steps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </Card>
            </section>

            <section id="howto" data-tour="guide-howto">
              <SectionTitle>How do I…?</SectionTitle>
              <div className="space-y-4">
                {HOWTO.map((g) => ({ ...g, items: g.items.filter((h) => h.for.includes(role)) }))
                  .filter((g) => g.items.length > 0)
                  .map((g) => (
                    <div key={g.group}>
                      <p className="mb-1.5 text-[13px] font-medium text-zinc-600">{g.group}</p>
                      <Card className="divide-y divide-zinc-100">
                        {g.items.map((h) => (
                          <Answer key={h.q} h={h} mine={h.for.includes(mine)} />
                        ))}
                      </Card>
                    </div>
                  ))}
              </div>
            </section>

            <section id="signs" data-tour="guide-signs">
              <SectionTitle>Signs and colours</SectionTitle>
              <div className="space-y-4">
                {SIGNS.map((g) => (
                  <div key={g.group}>
                    <p className="mb-1.5 text-[13px] font-medium text-zinc-600">{g.group}</p>
                    <Card className="divide-y divide-zinc-100">
                      {g.items.map((s) => (
                        <div key={s.name} className="flex items-center gap-4 px-5 py-2.5">
                          <span className={cn("flex shrink-0 justify-center", "badge" in s.show ? "w-32" : "w-7")}>
                            <Drawn show={s.show} />
                          </span>
                          <p className="text-sm text-zinc-600">
                            <span className="font-medium text-zinc-900">{s.name}.</span> {s.means}
                          </p>
                        </div>
                      ))}
                    </Card>
                  </div>
                ))}
              </div>
            </section>

            <section id="pages">
              <SectionTitle>Every page</SectionTitle>
              <div className="space-y-4">
                <Card className="divide-y divide-zinc-100">
                  <p className="px-5 py-3 text-sm font-semibold text-zinc-900">On every page</p>
                  {ALWAYS.map(([icon, name, does]) => (
                    <div key={name} className="flex items-center gap-4 px-5 py-2.5">
                      <Icon name={icon} className="text-[22px] text-zinc-500" />
                      <p className="text-sm text-zinc-600">
                        <span className="font-medium text-zinc-900">{name}.</span> {does}
                      </p>
                    </div>
                  ))}
                </Card>
                {PAGES.filter((p) => p.for.includes(role)).map((p) => (
                  <Card key={p.name}>
                    <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-5 py-3">
                      <Icon name={p.icon} className="text-[22px] text-zinc-500" />
                      <p className="min-w-40 flex-1 text-sm text-zinc-600">
                        <span className="font-semibold text-zinc-900">{p.name}.</span> {p.about}
                      </p>
                      {p.for.includes(mine) && (
                        <Link href={p.href} className={LINK}>
                          Show me this page
                        </Link>
                      )}
                    </div>
                    <Rows rows={p.has} />
                  </Card>
                ))}
              </div>
            </section>

            <section>
              <SectionTitle>Who can give tasks to whom</SectionTitle>
              <Card>
                <Rows rows={WHO} />
              </Card>
            </section>

            <section id="problems" data-tour="guide-problems">
              <SectionTitle>Something is wrong</SectionTitle>
              <Card className="divide-y divide-zinc-100">
                {PROBLEMS.filter((p) => p.for.includes(role)).map((p) => (
                  <Fold key={p.q} title={p.q}>
                    {p.a}
                  </Fold>
                ))}
              </Card>
            </section>

            <section id="app">
              <SectionTitle>Put 4DX on your phone or computer</SectionTitle>
              <Card className="space-y-3 p-5">
                <p className="max-w-[65ch] text-sm leading-relaxed text-zinc-700">It gets its own icon, like any other app. It also works with no internet. What you do is kept on your device. It&apos;s sent when you&apos;re back online.</p>
                <InstallSteps />
              </Card>
            </section>

            <section id="words">
              <SectionTitle>Words</SectionTitle>
              <Card>
                <Rows rows={WORDS} />
              </Card>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
