"use client";

import { useEffect, useState } from "react";
import { trpc } from "../trpc";
import { useAction } from "../app-state";
import { fmtDate, fmtValue } from "../format";
import { HelpButton } from "../help/tour";
import { ask, Button, cn, ErrorNote, Field, Input, Menu, MenuItem, Modal, Segmented, Select, Switch, Textarea } from "../ui";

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
  source?: GoalSource;
  confirmerId?: string | null;
  addsToParent?: boolean;
};

export type GoalSource = "CONFIRM" | "TASKS" | "TEAM_GOALS";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function toDateInput(d: Date | string) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

/** A goal that is finished or not, like opening an office. It's kept as a count of its big steps, so everything that works for numbers works for it. */
const STEPS = "steps";
const linesOf = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

/** Create or edit a goal. teamId = null → company goal. */
export function WigForm({ open, onClose, teamId, wig }: { open: boolean; onClose: () => void; teamId: string | null; wig?: WigLike }) {
  const action = useAction();
  const { data: orgGoals } = trpc.goals.orgGoals.useQuery(undefined, { enabled: open && teamId !== null });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [unit, setUnit] = useState("");
  const [kind, setKind] = useState<"number" | "finish">("number");
  const [deadline, setDeadline] = useState("");
  const [parentWigId, setParentWigId] = useState("");
  const [pickedSource, setSource] = useState<GoalSource | null>(null);
  const [confirmerId, setConfirmerId] = useState("");
  const [addsToParent, setAddsToParent] = useState(true);
  const { data: confirmers } = trpc.goals.confirmers.useQuery({ teamId }, { enabled: open });
  // A percentage can't be added up from tasks or teams, so someone has to say what it is.
  const source: GoalSource = pickedSource ?? (unit.trim() === "%" ? "CONFIRM" : teamId || kind === "finish" ? "TASKS" : "TEAM_GOALS");

  useEffect(() => {
    if (!open) return;
    setTitle(wig?.title ?? "");
    setDescription(wig?.description ?? "");
    setFrom(wig ? String(wig.fromValue) : "");
    setTo(wig ? String(wig.toValue) : "");
    setUnit(wig?.unit ?? "");
    setKind(wig && wig.unit === STEPS && wig.fromValue === 0 ? "finish" : "number");
    setDeadline(wig ? toDateInput(wig.deadline) : "");
    setParentWigId(wig?.parentWig?.id ?? "");
    setSource(wig?.source ?? null);
    setConfirmerId(wig?.confirmerId ?? "");
    setAddsToParent(wig?.addsToParent ?? true);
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

  // The big steps are written in the notes, one on each line. How many there are is the number to reach.
  const typeSteps = (text: string) => {
    setDescription(text);
    setTo(linesOf(text).length ? String(linesOf(text).length) : "");
  };
  const pickKind = (k: "number" | "finish") => {
    setKind(k);
    setSource(null);
    if (k === "finish") {
      setFrom("0");
      setUnit(STEPS);
      setTo(linesOf(description).length ? String(linesOf(description).length) : "");
    } else {
      setFrom("");
      setTo("");
      setUnit("");
    }
  };

  const valid = title.trim().length >= 3 && from !== "" && to !== "" && unit.trim() && deadline && (teamId === null || parentWigId);
  const sentence =
    kind === "finish"
      ? to !== "" && deadline
        ? `Finished in ${fmtValue(Number(to), STEPS)}, by ${fmtDate(new Date(`${deadline}T12:00`), { day: "numeric", month: "long", year: "numeric" })}`
        : "Finished by when"
      : from !== "" && to !== "" && unit && deadline
      ? `From ${fmtValue(Number(from), unit)} to ${fmtValue(Number(to), unit)} by ${fmtDate(new Date(`${deadline}T12:00`), { day: "numeric", month: "long", year: "numeric" })}`
      : "From X to Y by when";

  const missing =
    title.trim().length < 3
      ? "Say what the goal is first."
      : teamId !== null && !parentWigId
        ? "Pick the company goal it helps."
        : kind === "finish"
          ? to === "" ? "Write the steps first." : "Pick the day it should be finished."
          : from === "" ? "Say where the number is now." : to === "" ? "Say where the number should get to." : !unit.trim() ? "Say what you're counting, like clients or minutes." : "Pick the day it should be done by.";

  const submit = () => {
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      fromValue: Number(from),
      toValue: Number(to),
      unit: unit.trim(),
      deadline: new Date(`${deadline}T23:59:00`),
      source,
      confirmerId: source === "CONFIRM" ? confirmerId || null : null,
      addsToParent: teamId ? addsToParent : undefined,
    };
    if (wig) update.mutate({ id: wig.id, ...payload, parentWigId: teamId ? parentWigId : undefined });
    else create.mutate({ ...payload, teamId, parentWigId: teamId ? parentWigId : null });
  };

  const parent = orgGoals?.find((g) => g.id === parentWigId);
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
          <Button variant="primary" why={noParents ? "The MD has to set a company goal first." : !valid && missing} loading={create.isPending || update.isPending} onClick={submit}>
            {wig ? "Save" : "Set goal"}
          </Button>
        </>
      }
    >
      {noParents ? (
        <p className="text-sm text-zinc-600">Team goals help a company goal, and the MD hasn't set one yet. Once they do, you can set yours.</p>
      ) : (
        <div className="space-y-4">
          <div data-tour="gf-sentence" className="rounded-xl bg-zinc-900 px-4 py-3 text-white">
            <p className="text-xs uppercase tracking-wide text-zinc-300">{title.trim() || "Your goal"}</p>
            <p className="mt-0.5 text-lg font-semibold">{sentence}</p>
          </div>
          {teamId !== null && (
            <Field tour="gf-parent" label="Which company goal does it help?" >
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
          <Field tour="gf-title" label="What are you trying to achieve?" hint="What you want, not the work. e.g. “Get the bank online”, or “Answer support faster”.">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div data-tour="gf-kind">
            <p className="mb-1.5 text-[13px] font-medium text-zinc-800">How will you know you&apos;re there?</p>
            <Segmented<"number" | "finish">
              value={kind}
              onChange={pickKind}
              options={[
                { value: "number", label: "A number gets there" },
                { value: "finish", label: "It's finished" },
              ]}
            />
          </div>
          {kind === "finish" ? (
            <Field tour="gf-numbers" label="What are the big steps?" hint={linesOf(description).length ? `${fmtValue(linesOf(description).length, STEPS)}. The bar moves each time one is done.` : "One on each line. The bar moves each time one is done."}>
              <Textarea value={description} onChange={(e) => typeSteps(e.target.value)} rows={5} placeholder={"Visit the site\nDraw the design\nShow a demo\nTest it"} />
            </Field>
          ) : (
          <div data-tour="gf-numbers" className="grid gap-4 sm:grid-cols-3">
            <Field label="From (today)">
              <Input type="number" step="any" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To (target)">
              <Input type="number" step="any" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field label="Measured in">
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="minutes, sites, %" />
            </Field>
          </div>
          )}
          <Field tour="gf-deadline" label="By when?">
            <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="max-w-48" />
          </Field>
          <fieldset data-tour="gf-source">
            <legend className="mb-1.5 text-[13px] font-medium text-zinc-800">{kind === "finish" ? "How does the bar move?" : "How does this number move?"}</legend>
            <div className="space-y-2">
              {teamId === null && (
                <SourceOption value="TEAM_GOALS" picked={source} onPick={setSource} title="By itself, from team goals" body={`When a team's own goal counts ${unit.trim() || "the same thing"} and goes up, this goes up too.`} />
              )}
              <SourceOption value="TASKS" picked={source} onPick={setSource} title={kind === "finish" ? "When someone finishes a big step" : "When someone gets a result"} body="Give someone one big result, like “Finish the site survey”, for +1. It can stay open for months. The goal moves when they say it happened, then the Team Lead is asked if that's right." />
              <SourceOption value="CONFIRM" picked={source} onPick={setSource} title="Someone confirms it" body="For numbers tasks can't tell you, like how happy people are. They're asked once a week if it's still right." />
            </div>
            {source === "CONFIRM" && (
              <Field label="Who confirms it?" className="mt-3">
                <Select value={confirmerId} onChange={(e) => setConfirmerId(e.target.value)}>
                  <option value="">{confirmers?.usual ? `${confirmers.usual.name} (usual)` : teamId ? "The Team Lead" : "The MD Assistant"}</option>
                  {confirmers?.people
                    .filter((p) => p.id !== confirmers.usual?.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </Select>
              </Field>
            )}
            {teamId !== null &&
              parent?.source === "TEAM_GOALS" &&
              unit.trim() !== "" &&
              (same(parent.unit, unit) ? (
                <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[13px] text-zinc-700">
                  <Switch checked={addsToParent} onChange={(e) => setAddsToParent(e.target.checked)} />
                  Also move the company goal “{parent.title}”
                </label>
              ) : (
                <p className="mt-3 text-[13px] text-zinc-500">
                  The company goal counts {parent.unit} and this one counts {unit.trim()}, so this won&apos;t change its number.
                </p>
              ))}
          </fieldset>
          {kind === "number" && (
            <Field label="Notes (optional)">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
            </Field>
          )}
          <ErrorNote error={create.error ?? update.error} />
        </div>
      )}
    </Modal>
  );
}

function SourceOption({ value, picked, onPick, title, body }: { value: GoalSource; picked: GoalSource; onPick: (v: GoalSource) => void; title: string; body: string }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5", picked === value ? "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900" : "border-zinc-200 hover:border-zinc-400")}>
      <input type="radio" name="goal-source" checked={picked === value} onChange={() => onPick(value)} className="mt-1 h-4 w-4 accent-zinc-900" />
      <span>
        <span className="block text-sm font-medium text-zinc-900">{title}</span>
        <span className="block text-[13px] text-zinc-600">{body}</span>
      </span>
    </label>
  );
}

export function UpdateValueForm({ open, onClose, wig }: { open: boolean; onClose: () => void; wig: Pick<WigLike, "id" | "title" | "fromValue" | "toValue" | "currentValue" | "unit"> & { source?: GoalSource } }) {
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
      title={wig.source && wig.source !== "CONFIRM" ? "Correct the number" : "Update the number"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} why={value === "" && "Type the number first."} onClick={() => save.mutate({ id: wig.id, currentValue: Number(value) })}>
            Save
          </Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-zinc-600">
        {wig.title}: from {fmtValue(wig.fromValue, wig.unit)} to {fmtValue(wig.toValue, wig.unit)}. {wig.source && wig.source !== "CONFIRM" ? "It moves by itself, so only change it if it's wrong, for example when a step has to be done again." : "Where are you now?"}
      </p>
      <Field label={`Current value (${wig.unit})`}>
        <Input autoFocus type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} className="max-w-40" />
      </Field>
    </Modal>
  );
}

/** Everything else you can do with a goal, out of the way until needed. */
export function GoalMenu({ wigId, onEdit, onAddTarget, onCorrect }: { wigId: string; onEdit: () => void; onAddTarget: () => void; onCorrect?: () => void }) {
  const action = useAction();
  const close = trpc.goals.closeWig.useMutation({ onSuccess: () => action.onSuccess("Goal closed"), onError: action.onError });
  const pick = async (status: "ACHIEVED" | "MISSED" | "ABANDONED") => {
    const label = { ACHIEVED: "achieved", MISSED: "missed", ABANDONED: "abandoned" }[status];
    const drop = status === "ABANDONED";
    if (await ask({ title: drop ? "Drop this goal?" : `Close this goal as ${label}?`, body: "It leaves the Progress page, and its number stops moving.", yes: drop ? "Drop goal" : "Close goal", danger: drop, hold: drop })) close.mutate({ id: wigId, status });
  };
  return (
    <Menu trigger={(toggle) => <Button size="sm" variant="ghost" icon="more_horiz" onClick={toggle} aria-label="More for this goal" />}>
      {(closeMenu) => (
        <>
          <MenuItem icon="edit" onClick={() => { closeMenu(); onEdit(); }}>Edit goal</MenuItem>
          <MenuItem icon="add" onClick={() => { closeMenu(); onAddTarget(); }}>Add weekly target</MenuItem>
          {onCorrect && <MenuItem icon="exposure" onClick={() => { closeMenu(); onCorrect(); }}>Correct the number</MenuItem>}
          <div className="my-1 border-t border-zinc-100" />
          <MenuItem icon="emoji_events" onClick={() => { closeMenu(); pick("ACHIEVED"); }}>We reached it</MenuItem>
          <MenuItem icon="event_busy" onClick={() => { closeMenu(); pick("MISSED"); }}>We missed it</MenuItem>
          <MenuItem icon="delete" danger onClick={() => { closeMenu(); pick("ABANDONED"); }}>Drop this goal</MenuItem>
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
    action.onSuccess(lm ? "Weekly target updated" : "Weekly target added");
    onClose();
  };
  const create = trpc.goals.createLeadMeasure.useMutation({ onSuccess: done, onError: action.onError });
  const update = trpc.goals.updateLeadMeasure.useMutation({ onSuccess: done, onError: action.onError });
  const archive = trpc.goals.archiveLeadMeasure.useMutation({ onSuccess: () => { action.onSuccess("Weekly target removed"); onClose(); }, onError: action.onError });

  const valid = name.trim().length >= 3 && unit.trim() && Number(target) > 0;
  const missing = name.trim().length < 3 ? "Say what people should do first." : !unit.trim() ? "Say what you're counting, like visits or demos." : "Type how many a week. It has to be more than 0.";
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
      title={lm ? "Edit weekly target" : "Add a weekly target"}
      wide
      help={<HelpButton tour="lmForm" />}
      footer={
        <>
          {lm && (
            <Button variant="danger" className="mr-auto" loading={archive.isPending} onClick={async () => (await ask({ title: "Remove this weekly target?", body: "It leaves the Progress page. Tasks already done stay.", yes: "Remove", hold: true, danger: true })) && archive.mutate({ id: lm.id })}>
              Remove
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" why={!valid && missing} loading={create.isPending || update.isPending} onClick={submit}>
            {lm ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div data-tour="lf-tip" className="rounded-lg bg-sky-50 px-3 py-2.5 text-[13px] text-sky-900">
          Pick something people can simply decide to do each week: “20 push-ups”, not “get fit”.
        </div>
        <Field tour="lf-name" label="What will people do?">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Site visits" />
        </Field>
        <div data-tour="lf-target" className="grid gap-4 sm:grid-cols-3">
          <Field label="How many a week?">
            <Input type="number" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} />
          </Field>
          <Field label="Counted in">
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="visits, devices, demos" />
          </Field>
          <Field label="Target is">
            <Select value={targetType} onChange={(e) => setTargetType(e.target.value as "PER_PERSON" | "TOTAL")}>
              <option value="PER_PERSON">Per person</option>
              <option value="TOTAL">For the whole {isTeam ? "team" : "company"}</option>
            </Select>
          </Field>
        </div>
        {isTeam && (
          <Field tour="lf-feeds" label="Does it count toward a company target too? (optional)" hint="Everything counted here will also count there, automatically.">
            <Select value={feeds} onChange={(e) => setFeeds(e.target.value)} disabled={parentLms.length === 0}>
              <option value="">{parentLms.length === 0 ? "The company goal has no weekly targets yet" : "No — team only"}</option>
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
