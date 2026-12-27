"use client";

import { useState } from "react";
import { create } from "zustand";
import { usePathname, useRouter } from "next/navigation";
import type { Me } from "../types";
import { Button, cn, Icon, Modal, Progress } from "../ui";
import { useMe } from "../app-state";
import { PATHS, roleOf } from "./lessons";
import { openPractice } from "./practice";
import { useTour } from "./tour";

/** The whole idea in a minute, as one small story, for someone nobody has told anything. */
export const useIntro = create<{ open: boolean }>(() => ({ open: false }));
export const openIntro = () => useIntro.setState({ open: true });

function Picture({ children }: { children: React.ReactNode }) {
  return (
    <div aria-hidden className="flex h-44 flex-col items-center justify-center gap-2 rounded-xl bg-zinc-100 px-6">
      {children}
    </div>
  );
}

function Box({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("w-full max-w-72 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left", className)}>{children}</div>;
}

function Bar({ name, value, of, text }: { name: string; value: number; of: number; text: string }) {
  return (
    <>
      <p className="mb-2 flex justify-between text-sm">
        <span className="font-medium text-zinc-900">{name}</span>
        <span className="text-zinc-600">{text}</span>
      </p>
      <Progress value={value / of} health="green" />
    </>
  );
}

function Job({ done, children }: { done?: boolean; children: string }) {
  return (
    <p className={cn("flex items-center gap-2.5 py-1 text-sm", done ? "text-zinc-500" : "text-zinc-900")}>
      <Icon name={done ? "check_circle" : "radio_button_unchecked"} filled={done} className={cn("text-[22px]", done ? "text-emerald-600" : "text-zinc-400")} />
      <span className={done ? "line-through" : undefined}>{children}</span>
    </p>
  );
}

const Lines = ({ of }: { of: string[][] }) =>
  of.map(([icon, text]) => (
    <p key={text} className="flex items-center gap-2.5">
      <Icon name={icon} className="text-[20px] text-zinc-500" />
      {text}
    </p>
  ));

const Up = () => <Icon name="arrow_upward" className="text-[20px] text-emerald-600" />;

function yourPart(me: Me): { title: string; lines: string[] } {
  if (me.isAdmin && me.teams.length === 0) return { title: "Your part: you set it up", lines: ["Add the people.", "Choose who is the MD.", "Make the teams, and choose who leads each one."] };
  if (me.isOrgLeader) return { title: "Your part: you lead the company", lines: ["Set the company goal.", "Look at Progress to see which team needs help.", "When a number goes up, you're asked if it's right. Say Yes or No."] };
  if (me.managesATeam) return { title: `Your part: you ${me.leadsATeam ? "lead" : "help lead"} the team`, lines: ["Set the team's goal and weekly targets.", "Give people tasks, and help whoever is stuck.", "When a number goes up, you're asked if it's right. Say Yes or No."] };
  return { title: "Your part", lines: ["Open 4DX every morning.", "Do the task at the top. Press the circle when it's done.", "Can't go on? Open the task and press “I'm stuck”."] };
}

function slides(me: Me): { title: string; body: string; picture: React.ReactNode }[] {
  const part = yourPart(me);
  return [
    {
      title: "What is 4DX?",
      body: "It's an app that helps our team finish big things. It answers three questions.",
      picture: (
        <Picture>
          <Box className="space-y-1.5 text-sm text-zinc-800">
            <Lines of={[["flag", "What is our big goal?"], ["checklist", "What do I do today?"], ["trending_up", "Are we winning?"]]} />
          </Box>
        </Picture>
      ),
    },
    {
      title: "Think about getting fit",
      body: "You want to be fit by June. You can't do that today. But today, you can do 20 push-ups. You tick off each day. And every Sunday, you talk about it with a friend.",
      picture: (
        <Picture>
          <Box className="space-y-1.5 text-sm text-zinc-800">
            <Lines of={[["flag", "The goal: be fit by June"], ["checklist", "The weekly work: push-ups"], ["trending_up", "The score: 6 of 7 days"], ["groups", "The talk: every Sunday"]]} />
          </Box>
        </Picture>
      ),
    },
    {
      title: "4DX is the same four things",
      body: "A goal. Weekly work. A score. And a short talk. Four good habits, for a team at work. That's the four in the name. Now let's see each one.",
      picture: (
        <Picture>
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-zinc-900 text-3xl font-black text-white">4DX</span>
        </Picture>
      ),
    },
    {
      title: "1. The goal",
      body: "It's the big thing you all want, and it has a last day. This team wants to get a bank online by 10 July. It takes 8 big steps. They did 3.",
      picture: (
        <Picture>
          <Box>
            <Bar name="Get the bank online" value={3} of={8} text="3 of 8 steps" />
          </Box>
        </Picture>
      ),
    },
    {
      title: "2. The weekly work",
      body: "8 steps take months. So what can they do this week? Each person sets up 15 devices. When they all do that, the next big step is done.",
      picture: (
        <Picture>
          <Box>
            <Bar name="Get the bank online" value={4} of={8} text="4 of 8 steps" />
          </Box>
          <Up />
          <Box>
            <Bar name="Set up devices" value={15} of={15} text="15 of 15 this week" />
          </Box>
        </Picture>
      ),
    },
    {
      title: "3. The score",
      body: "Your jobs are on your Tasks page. Your Team Lead gives them to you, and you can add your own. When one is done, press the circle. 4DX counts it, and everyone can see if you're winning.",
      picture: (
        <Picture>
          <Box>
            <Bar name="Set up devices" value={7} of={15} text="7 of 15 this week" />
          </Box>
          <Up />
          <Box className="py-1.5">
            <Job done>Set up the front desk router</Job>
          </Box>
        </Picture>
      ),
    },
    {
      title: "4. The short talk",
      body: "Once a week, the team gets on a call. You ask three things. How are we doing? Who is stuck? What will we each do next?",
      picture: (
        <Picture>
          <Box className="space-y-1.5 text-sm text-zinc-800">
            <Lines of={[["trending_up", "How are we doing?"], ["front_hand", "Who is stuck?"], ["checklist", "What will we each do next?"]]} />
          </Box>
        </Picture>
      ),
    },
    {
      title: part.title,
      body: "That's all there is to it. Now try it yourself, on a pretend screen.",
      picture: (
        <Picture>
          <Box className="space-y-2 text-sm text-zinc-800">
            {part.lines.map((l, i) => (
              <p key={l} className="flex gap-2.5">
                <span className="font-semibold text-zinc-400">{i + 1}</span>
                {l}
              </p>
            ))}
          </Box>
        </Picture>
      ),
    },
  ];
}

export function Intro() {
  const open = useIntro((s) => s.open);
  const { data: me } = useMe();
  if (!open || !me) return null;
  return <Slides me={me} />;
}

function Slides({ me }: { me: Me }) {
  const [at, setAt] = useState(0);
  const router = useRouter();
  const pathname = usePathname();
  const { pageKey, start } = useTour();
  const all = slides(me);
  const slide = all[at];
  const last = at === all.length - 1;
  const close = () => useIntro.setState({ open: false });
  const home = me.isAdmin && me.teams.length === 0 ? "/dashboard/admin" : "/dashboard";
  const practise = () => {
    close();
    openPractice(PATHS[roleOf(me)][0]);
  };
  const showPage = () => {
    close();
    if (pathname === home && pageKey) start(pageKey, me);
    else router.push(`${home}?help=1`);
  };
  return (
    <Modal
      open
      onClose={close}
      title="How 4DX works"
      savesAsYouGo
      footer={
        <>
          {at > 0 && (
            <Button className="mr-auto" onClick={() => setAt(at - 1)}>
              Back
            </Button>
          )}
          {last && <Button onClick={showPage}>Show me my page</Button>}
          <Button variant="primary" onClick={() => (last ? practise() : setAt(at + 1))}>
            {last ? "Try it" : "Next"}
          </Button>
        </>
      }
    >
      {slide.picture}
      <div aria-live="polite" className="min-h-32 pt-5">
        <h3 className="text-lg font-semibold text-zinc-900">{slide.title}</h3>
        <p className="mt-1.5 text-[15px] leading-relaxed text-zinc-700">{slide.body}</p>
      </div>
      <div className="flex justify-center gap-1.5 pt-4" aria-label={`Page ${at + 1} of ${all.length}`} role="img">
        {all.map((s, i) => (
          <span key={s.title} className={cn("h-1.5 rounded-full", i === at ? "w-5 bg-zinc-900" : "w-1.5 bg-zinc-300")} />
        ))}
      </div>
    </Modal>
  );
}
