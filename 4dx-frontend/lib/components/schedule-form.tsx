"use client";

import { useEffect, useState } from "react";
import { trpc } from "../trpc";
import { useAction } from "../app-state";
import { WEEKDAYS } from "../format";
import { Button, Field, Input, Modal, Select } from "../ui";

export function ScheduleForm({
  open,
  onClose,
  teamId,
  current,
}: {
  open: boolean;
  onClose: () => void;
  teamId: string | null;
  current: { day: number | null; time: string | null; link: string | null; timeZone?: string };
}) {
  const [day, setDay] = useState("1");
  const [time, setTime] = useState("09:00");
  const [link, setLink] = useState("");
  const action = useAction();
  useEffect(() => {
    if (!open) return;
    setDay(current.day === null ? "1" : String(current.day));
    setTime(current.time ?? "09:00");
    setLink(current.link ?? "");
  }, [open, current.day, current.time, current.link]);
  const save = trpc.meetings.updateSchedule.useMutation({
    onSuccess: () => {
      action.onSuccess("Meeting schedule saved");
      onClose();
    },
    onError: action.onError,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Weekly meeting"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ teamId, day: Number(day), time, link: link.trim() || null })}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-zinc-600">
          Everyone gets a reminder 15 minutes before, and a “Join call” banner while it's on. Keep it short: 20–30 minutes.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Day">
            <Select value={day} onChange={(e) => setDay(e.target.value)}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  Every {d}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Time${current.timeZone ? ` (${current.timeZone})` : ""}`}>
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label="Call link" hint="Google Meet, Zoom, Teams, anything. Use a recurring link so it never changes.">
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://meet.google.com/…" />
        </Field>
      </div>
    </Modal>
  );
}
