"use client";

import { useState } from "react";
import { trpc } from "../trpc";
import { useAction } from "../app-state";
import type { RouterOutputs } from "../types";
import { Avatar, Button, Icon, Modal } from "../ui";
import { PersonPicker } from "./tasks";

/** "Also joining: Ngozi ×  + Add someone". For people who are in this one meeting only. */
export function MeetingGuests({ meeting }: { meeting: RouterOutputs["meetings"]["get"] }) {
  const [open, setOpen] = useState(false);
  const action = useAction();
  const add = trpc.meetings.addGuest.useMutation({
    onSuccess: () => {
      action.onSuccess("Added. They've been told");
      setOpen(false);
    },
    onError: action.onError,
  });
  const remove = trpc.meetings.removeGuest.useMutation({ onSuccess: () => action.onSuccess("Taken off this meeting"), onError: action.onError });
  const guests = meeting.participants.filter((p) => p.guest);
  if (!meeting.canRun && guests.length === 0) return null;
  const which = meeting.active ? "this meeting" : "the next meeting";

  return (
    <div data-tour="meeting-guests" className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-600">
      {guests.length > 0 && <span>Also joining {which}:</span>}
      {guests.map((g) => (
        <span key={g.id} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-zinc-200 bg-white pl-1 pr-2.5 text-zinc-900">
          <Avatar name={g.name} size="sm" />
          {g.name}
          {meeting.canRun && (
            <button aria-label={`Take ${g.name} off ${which}`} title={`Take ${g.name} off ${which}`} disabled={remove.isPending} onClick={() => remove.mutate({ teamId: meeting.teamId, userId: g.id })} className="-mr-1 flex text-zinc-500 hover:text-zinc-900">
              <Icon name="close" className="text-[16px]" />
            </button>
          )}
        </span>
      ))}
      {meeting.canRun && (
        <Button size="sm" variant="ghost" icon="person_add" className={guests.length === 0 ? "-ml-3" : undefined} onClick={() => setOpen(true)}>
          Add someone to {which}
        </Button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={`Add someone to ${which}`}>
        <p className="mb-3 text-[13px] text-zinc-600">
          Click a name. They&apos;re told straight away, get a Join call button, and you can give them a task in the meeting. It&apos;s for {meeting.active ? "this one" : "the next one"} only.
        </p>
        <div className={add.isPending ? "pointer-events-none opacity-60" : undefined}>
          <PersonPicker mode="help" value={null} exclude={meeting.participants.map((p) => p.id)} onChange={(userId) => add.mutate({ teamId: meeting.teamId, userId })} />
        </div>
      </Modal>
    </div>
  );
}
