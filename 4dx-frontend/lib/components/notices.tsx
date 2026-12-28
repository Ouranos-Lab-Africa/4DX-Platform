"use client";

import { useRouter } from "next/navigation";
import { create } from "zustand";
import { useGoalUi, useTaskUi } from "../app-state";
import { timeAgo } from "../format";
import { Button, Modal } from "../ui";

export type Notice = { title: string; body?: string; link?: string; answered?: boolean; createdAt: Date | string };

const useReading = create<{ notice: Notice | null }>(() => ({ notice: null }));

/** A notification opens the very thing it's about. One that isn't about a task, goal, team or meeting opens on its own. */
export function useOpenNotice() {
  const router = useRouter();
  const { openTask, closeTask } = useTaskUi();
  const { openGoal, closeGoal } = useGoalUi();
  return (notice: Notice) => {
    closeTask();
    closeGoal();
    const url = new URL(notice.link ?? "/dashboard", window.location.origin);
    const task = url.searchParams.get("task");
    const goal = url.searchParams.get("goal");
    if (task) openTask(task);
    else if (goal) openGoal(goal, [`${notice.title} (${timeAgo(notice.createdAt)})`, notice.body].filter(Boolean).join("\n"));
    else if (url.pathname === "/dashboard") useReading.setState({ notice });
    else router.push(url.pathname + url.search);
  };
}

/** Text with any web address in it made clickable, such as a meeting's call link. */
function WithLinks({ text }: { text: string }) {
  return text.split(/(https?:\/\/\S+)/).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all font-medium text-zinc-900 underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

/** One notification on its own. Once per app. */
export function NoticeDialog() {
  const router = useRouter();
  const reading = useReading((s) => s.notice);
  const close = () => useReading.setState({ notice: null });
  return (
    <Modal
      open={Boolean(reading)}
      onClose={close}
      title={reading?.title ?? ""}
      footer={
        <>
          <Button onClick={close}>Close</Button>
          <Button variant="primary" onClick={() => { close(); router.push("/dashboard"); }}>
            See my tasks
          </Button>
        </>
      }
    >
      {reading?.body && (
        <p className="whitespace-pre-line text-sm text-zinc-700">
          <WithLinks text={reading.body} />
        </p>
      )}
      <p className="mt-2 text-[13px] text-zinc-500">{reading && timeAgo(reading.createdAt)}</p>
    </Modal>
  );
}
