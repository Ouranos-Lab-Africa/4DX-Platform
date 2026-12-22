"use client";

import { useEffect, useState } from "react";
import { trpc } from "../trpc";
import { useAction } from "../app-state";
import { fmtDate, fmtValue } from "../format";
import { HelpButton } from "../help/tour";
import { Button, ErrorNote, Field, Input, Menu, MenuItem, Modal, Select, Textarea } from "../ui";

type WigLike = {
  id: string;
  title: string;
  description: string | null;
  fromValue: number;
  toValue: number;
  currentValue: number;
  unit: string;
  deadline: Date;
  parentWig?: { id: string; title: string } | null;
};

function toDateInput(d: Date | string) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

/** Create or edit a goal. teamId = null → company goal. */
export function WigForm({ open, onClose, teamId, wig }: { open: boolean; onClose: () => void; teamId: string | null; wig?: WigLike }) {
  const action = useAction();
  const { data: orgGoals } = trpc.goals.orgGoals.useQuery(undefined, { enabled: open && teamId !== null });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [unit, setUnit] = useState("");
  const [deadline, setDeadline] = useState("");
  const [parentWigId, setParentWigId] = useState("");

  useEffect(() => {
    if (!open) return;
    setTitle(wig?.title ?? "");
    setDescription(wig?.description ?? "");
    setFrom(wig ? String(wig.fromValue) : "");
    setTo(wig ? String(wig.toValue) : "");
    setUnit(wig?.unit ?? "");
    setDeadline(wig ? toDateInput(wig.deadline) : "");
    setParentWigId(wig?.parentWig?.id ?? "");
  }, [open, wig]);

  useEffect(() => {
    if (open && !wig && teamId && orgGoals?.length === 1) setParentWigId(orgGoals[0].id);
  }, [open, wig, teamId, orgGoals]);

  const done = () => {
    action.onSuccess(wig ? "Goal updated" : "Goal set");
    onClose();
  };
  const create = trpc.goals.createWig.useMutation({ onSuccess: done, onError: action.onError });
  const update = trpc.goals.updateWig.useMutation({ onSuccess: done, onError: action.onError });

  const valid = title.trim().length >= 3 && from !== "" && to !== "" && unit.trim() && deadline && (teamId === null || parentWigId);
  const sentence =
    from !== "" && to !== "" && unit && deadline
      ? `From ${fmtValue(Number(from), unit)} to ${fmtValue(Number(to), unit)} by ${fmtDate(new Date(`${deadline}T12:00`), { day: "numeric", month: "long", year: "numeric" })}`
      : "From X to Y by when";

  const submit = () => {
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      fromValue: Number(from),
      toValue: Number(to),
      unit: unit.trim(),
      deadline: new Date(`${deadline}T23:59:00`),
    };
    if (wig) update.mutate({ id: wig.id, ...payload, parentWigId: teamId ? parentWigId : undefined });
    else create.mutate({ ...payload, teamId, parentWigId: teamId ? parentWigId : null });
  };

  const noParents = teamId !== null && orgGoals && orgGoals.length === 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={wig ? "Edit goal" : teamId ? "Set a team goal" : "Set a company goal"}
      help={<HelpButton tour="goalForm" />}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || noParents} loading={create.isPending || update.isPending} onClick={submit}>
            {wig ? "Save" : "Set goal"}
          </Button>
        </>
      }
    >
      {noParents ? (
        <p className="text-sm text-zinc-600">Team goals have to support a company goal, and the MD hasn't set one yet. Once they do, you can set yours.</p>
      ) : (
        <div className="space-y-4">
          <div data-tour="gf-sentence" className="rounded-xl bg-zinc-900 px-4 py-3 text-white">
            <p className="text-xs uppercase tracking-wide text-zinc-400">{title.trim() || "Your goal"}</p>
            <p className="mt-0.5 text-lg font-semibold">{sentence}</p>
          </div>
          {teamId !== null && (
            <Field tour="gf-parent" label="Supports which company goal?" hint="Every team goal must help win one of the company's goals.">
              <Select value={parentWigId} onChange={(e) => setParentWigId(e.target.value)}>
                <option value="">Choose…</option>
                {orgGoals?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field tour="gf-title" label="What are you trying to achieve?" hint="The result, not the activity. e.g. “Sign new corporate clients”.">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div data-tour="gf-numbers" className="grid gap-4 sm:grid-cols-3">
            <Field label="From (today)">
              <Input type="number" step="any" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To (target)">
              <Input type="number" step="any" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field label="Measured in">
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="clients, ₦M, %" />
            </Field>
          </div>
          <Field tour="gf-deadline" label="By when?">
            <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="max-w-48" />
          </Field>
          <Field label="Notes (optional)">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </Field>
          <ErrorNote error={create.error ?? update.error} />
        </div>
      )}
    </Modal>
  );
}

export function UpdateValueForm({ open, onClose, wig }: { open: boolean; onClose: () => void; wig: WigLike }) {
  const [value, setValue] = useState(String(wig.currentValue));
  const action = useAction();
  useEffect(() => {
    if (open) setValue(String(wig.currentValue));
  }, [open, wig.currentValue]);
  const save = trpc.goals.updateWigValue.useMutation({
    onSuccess: () => {
      action.onSuccess("Number updated");
      onClose();
    },
    onError: action.onError,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Update the number"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} disabled={value === ""} onClick={() => save.mutate({ id: wig.id, currentValue: Number(value) })}>
            Save
          </Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-zinc-600">
        {wig.title}: from {fmtValue(wig.fromValue, wig.unit)} to {fmtValue(wig.toValue, wig.unit)}. Where are you now?
      </p>
      <Field label={`Current value (${wig.unit})`}>
        <Input autoFocus type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} className="max-w-40" />
      </Field>
    </Modal>
  );
}

export function CloseWigMenu({ wigId }: { wigId: string }) {
  const action = useAction();
  const close = trpc.goals.closeWig.useMutation({ onSuccess: () => action.onSuccess("Goal closed"), onError: action.onError });
  const pick = (status: "ACHIEVED" | "MISSED" | "ABANDONED") => {
    const label = { ACHIEVED: "achieved", MISSED: "missed", ABANDONED: "abandoned" }[status];
    if (confirm(`Close this goal as ${label}? It leaves the scoreboard.`)) close.mutate({ id: wigId, status });
  };
  return (
    <Menu trigger={(toggle) => <Button size="sm" variant="ghost" icon="more_horiz" onClick={toggle} aria-label="More" />}>
      {(closeMenu) => (
        <>
          <MenuItem icon="emoji_events" onClick={() => { closeMenu(); pick("ACHIEVED"); }}>Close as achieved</MenuItem>
          <MenuItem icon="event_busy" onClick={() => { closeMenu(); pick("MISSED"); }}>Close as missed</MenuItem>
          <MenuItem icon="delete" danger onClick={() => { closeMenu(); pick("ABANDONED"); }}>Abandon</MenuItem>
        </>
      )}
    </Menu>
  );
}

type LmLike = {
  id: string;
  name: string;
  description: string | null;
  unit: string;
  target: number;
  targetType: "PER_PERSON" | "TOTAL";
  feeds?: { id: string; name: string } | null;
};

/** Create or edit a lead measure. For team goals, it may feed a lead measure of the supported company goal. */
export function LeadMeasureForm({
  open,
  onClose,
  wigId,
  isTeam,
  parentWigId,
  lm,
}: {
  open: boolean;
  onClose: () => void;
  wigId: string;
  isTeam: boolean;
  parentWigId?: string | null;
  lm?: LmLike;
}) {
  const action = useAction();
  const { data: orgGoals } = trpc.goals.orgGoals.useQuery(undefined, { enabled: open && isTeam });
  const parentLms = orgGoals?.find((g) => g.id === parentWigId)?.leadMeasures ?? [];
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [unit, setUnit] = useState("");
  const [target, setTarget] = useState("");
  const [targetType, setTargetType] = useState<"PER_PERSON" | "TOTAL">(isTeam ? "PER_PERSON" : "TOTAL");
  const [feeds, setFeeds] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(lm?.name ?? "");
    setDescription(lm?.description ?? "");
    setUnit(lm?.unit ?? "");
    setTarget(lm ? String(lm.target) : "");
    setTargetType(lm?.targetType ?? (isTeam ? "PER_PERSON" : "TOTAL"));
    setFeeds(lm?.feeds?.id ?? "");
  }, [open, lm, isTeam]);

  const done = () => {
    action.onSuccess(lm ? "Lead measure updated" : "Lead measure added");
    onClose();
  };
  const create = trpc.goals.createLeadMeasure.useMutation({ onSuccess: done, onError: action.onError });
  const update = trpc.goals.updateLeadMeasure.useMutation({ onSuccess: done, onError: action.onError });
  const archive = trpc.goals.archiveLeadMeasure.useMutation({ onSuccess: () => { action.onSuccess("Lead measure removed"); onClose(); }, onError: action.onError });

  const valid = name.trim().length >= 3 && unit.trim() && Number(target) > 0;
  const submit = () => {
    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      unit: unit.trim(),
      target: Number(target),
      targetType,
      parentLeadMeasureId: isTeam ? feeds || null : null,
    };
    if (lm) update.mutate({ id: lm.id, ...payload });
    else create.mutate({ wigId, ...payload });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lm ? "Edit lead measure" : "Add a lead measure"}
      wide
      help={<HelpButton tour="lmForm" />}
      footer={
        <>
          {lm && (
            <Button variant="danger" className="mr-auto" loading={archive.isPending} onClick={() => confirm("Remove this lead measure? Past tasks stay, but it leaves the scoreboard.") && archive.mutate({ id: lm.id })}>
              Remove
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid} loading={create.isPending || update.isPending} onClick={submit}>
            {lm ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div data-tour="lf-tip" className="rounded-lg bg-sky-50 px-3 py-2.5 text-[13px] text-sky-900">
          <span className="font-semibold">A good lead measure</span> is something the team <em>does</em> every week that predicts the goal and that they control: “15 prospect calls”, not “close 3 deals”.
        </div>
        <Field tour="lf-name" label="What will people do?">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Prospect calls" />
        </Field>
        <div data-tour="lf-target" className="grid gap-4 sm:grid-cols-3">
          <Field label="Weekly target">
            <Input type="number" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} />
          </Field>
          <Field label="Counted in">
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="calls, demos, visits" />
          </Field>
          <Field label="Target is">
            <Select value={targetType} onChange={(e) => setTargetType(e.target.value as "PER_PERSON" | "TOTAL")}>
              <option value="PER_PERSON">Per person</option>
              <option value="TOTAL">For the whole {isTeam ? "team" : "company"}</option>
            </Select>
          </Field>
        </div>
        {isTeam && (
          <Field tour="lf-feeds" label="Also counts toward a company lead measure? (optional)" hint="Everything counted here will also count there, automatically.">
            <Select value={feeds} onChange={(e) => setFeeds(e.target.value)} disabled={parentLms.length === 0}>
              <option value="">{parentLms.length === 0 ? "The company goal has no lead measures yet" : "No — team only"}</option>
              {parentLms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Notes (optional)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="What counts, what doesn't" />
        </Field>
        <ErrorNote error={create.error ?? update.error} />
      </div>
    </Modal>
  );
}
