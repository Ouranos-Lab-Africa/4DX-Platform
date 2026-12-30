import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

const CONTACT = "4dxouranos@gmail.com";

/** Public: Google asks for a page like this before 4DX may send from a Gmail mailbox. Keep it true when 4DX changes. */
const PARTS: [string, string[]][] = [
  ["What 4DX is", ["4DX is a private app for teams at Ouranos Technologies. People use it to plan their work together. Only people an Admin has added can sign in."]],
  [
    "What it keeps",
    [
      "Your name, your work email, your team and your role.",
      "The work you put in it: tasks, goals, comments, meetings and requests for help.",
      "A record of changes, so a team can see who did what.",
      "Your password, scrambled so that nobody can read it.",
    ],
  ],
  ["Who can see it", ["Everyone in the company can see your name, email, team and role. Your team and the people who lead it can see your work. Admins look after the accounts.", "If an Admin links another work app, like the company's CRM, that app can get news about tasks and goals."]],
  ["Where it's kept", ["On servers run by Render and Neon, in Europe. A copy of your last screens stays on your own device, so 4DX works without internet."]],
  [
    "Google and Microsoft",
    [
      "An Admin can link one Gmail or Outlook mailbox. 4DX uses it only to send its own emails, like reminders and password links. It can't read that mailbox.",
      "4DX keeps the mailbox's address and a locked permission to send. An Admin can unlink it at any time, and 4DX then deletes both.",
      "4DX follows the Google API Services User Data Policy, including its Limited Use rules.",
    ],
  ],
  ["What it doesn't do", ["No ads. No selling or sharing your details for marketing. No tracking on other websites. The only cookies are for signing in and linking a mailbox."]],
  ["Leaving, or asking for a change", ["When you leave, an Admin switches your account off. Your past work stays, so the team doesn't lose it. To see, fix or remove your details, ask your Admin or write to the address below."]],
];

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-page px-6 py-12 sm:py-16">
      <article className="mx-auto max-w-[65ch]">
        <h1 className="text-2xl font-semibold text-zinc-900">Privacy in 4DX</h1>
        <p className="mt-1 text-sm text-zinc-500">Last changed 30 December 2026</p>
        {PARTS.map(([title, lines]) => (
          <section key={title} className="mt-8">
            <h2 className="text-[15px] font-semibold text-zinc-900">{title}</h2>
            {lines.map((line) => (
              <p key={line} className="mt-2 text-sm leading-relaxed text-zinc-700">
                {line}
              </p>
            ))}
          </section>
        ))}
        <p className="mt-8 text-sm text-zinc-700">
          Questions? Write to{" "}
          <a href={`mailto:${CONTACT}`} className="font-medium text-zinc-900 underline">
            {CONTACT}
          </a>
          .
        </p>
        <p className="mt-8 text-sm">
          <Link href="/login" className="font-medium text-zinc-900 underline">
            Go to 4DX
          </Link>
        </p>
      </article>
    </main>
  );
}
