"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { trpc } from "@/lib/trpc";
import { useAction } from "@/lib/app-state";
import { fmtRelative } from "@/lib/format";
import type { RouterOutputs } from "@/lib/types";
import { ask, Badge, Button, Card, ErrorNote, Field, IconButton, Icon, Input, Menu, MenuItem, Modal, PageLoading, Segmented, Select, toast } from "@/lib/ui";

type Data = RouterOutputs["connections"]["get"];
type Person = { id: string; name: string; orgRole: string; deactivatedAt: Date | string | null };

const EVENTS = [
  ["task.created", "A task is made"],
  ["task.done", "A task is finished"],
  ["task.stuck", "Someone is stuck"],
  ["goal.moved", "A goal's number changes"],
  ["goal.closed", "A goal is closed"],
] as const;
type AppEvent = (typeof EVENTS)[number][0];

type Kind = "OUTLOOK" | "GMAIL";
const NAME: Record<Kind, string> = { OUTLOOK: "Outlook", GMAIL: "Gmail" };
const linkMailbox = (kind: Kind) => window.location.assign(`/api/${kind.toLowerCase()}/link`);

/** How the visit to Microsoft or Google went, said once when they come back. */
const cameBack = (name: string): Record<string, [string, "ok" | "error"]> => ({
  linked: [`${name} is linked. 4DX can send emails now`, "ok"],
  cancelled: [`${name} wasn't linked`, "error"],
  admin: ["Your company's Microsoft admin has to allow 4DX first. Ask them, then try again", "error"],
  unticked: ["Google asks if 4DX may send email. Tick that box, then try again", "error"],
  notready: [`The ${name} settings aren't in place yet`, "error"],
  failed: [`${name} wasn't linked. Please try again`, "error"],
});

export function Connections({ people }: { people: Person[] }) {
  const params = useSearchParams();
  const how = params.get("mail");
  const from = params.get("from") === "GMAIL" ? "GMAIL" : "OUTLOOK";
  const { data, error } = trpc.connections.get.useQuery();
  useEffect(() => {
    if (!how) return;
    const said = cameBack(NAME[from])[how];
    if (said) toast(...said);
    replaceQuery("/dashboard/admin?tab=connections");
  }, [how, from]);

  if (error) return <ErrorNote error={error} />;
  if (!data) return <PageLoading kind="rows" />;
  return (
    <div className="max-w-3xl space-y-8">
      <Email data={data} />
      <Keys data={data} people={people.filter((p) => !p.deactivatedAt && p.orgRole !== "ADMIN")} />
      <Apps data={data} />
    </div>
  );
}

function Section({ title, body, action, children, tour }: { title: string; body: string; action?: React.ReactNode; children: React.ReactNode; tour: string }) {
  return (
    <section data-tour={tour}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[15px] font-semibold text-zinc-900">{title}</h2>
          <p className="mt-0.5 max-w-[65ch] text-[13px] leading-relaxed text-zinc-600">{body}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ─── Email ──────────────────────────────────────────────────────────────────

function Email({ data }: { data: Data }) {
  const action = useAction();
  const test = trpc.connections.testEmail.useMutation({ onSuccess: ({ to }) => action.onSuccess(`Sent to ${to}. Check your inbox`), onError: action.onError });
  const unlink = trpc.connections.unlinkMailbox.useMutation({ onSuccess: () => action.onSuccess("The mailbox is unlinked"), onError: action.onError });
  const box = data.mailbox;
  return (
    <Section tour="connect-outlook" title="Email" body="4DX sends reminders, new tasks and forgotten-password links from this mailbox.">
      <Card className="divide-y divide-zinc-100">
        {box ? (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
              <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-900">
                  <span className="break-all">{box.email}</span>
                  {box.problem ? <Badge tone="amber">Needs a look</Badge> : <Badge tone="green">Linked</Badge>}
                </p>
                <p className="mt-0.5 text-[13px] text-zinc-500">
                  {NAME[box.kind]} · {box.problem ?? (box.lastSentAt ? `Last email ${fmtRelative(box.lastSentAt)}` : "No emails sent yet")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {box.problem && data.ready[box.kind] && (
                  <Button variant="primary" onClick={() => linkMailbox(box.kind)}>
                    Link again
                  </Button>
                )}
                <Button loading={test.isPending} onClick={() => test.mutate()}>
                  Send me a test
                </Button>
                <Menu trigger={(toggle) => <IconButton icon="more_horiz" label="More" onClick={toggle} />}>
                  {(close) => (
                    <>
                      {data.ready[box.kind] && (
                        <MenuItem icon="swap_horiz" onClick={() => { close(); linkMailbox(box.kind); }}>
                          Use another mailbox
                        </MenuItem>
                      )}
                      <MenuItem icon="link_off" danger onClick={async () => { close(); if (await ask({ title: `Unlink ${NAME[box.kind]}?`, body: "4DX will stop sending emails. People still get their messages inside 4DX.", yes: "Unlink", danger: true })) unlink.mutate(); }}>
                        Unlink
                      </MenuItem>
                    </>
                  )}
                </Menu>
              </div>
            </div>
            {box.kind === "GMAIL" && <Switch data={data} />}
          </>
        ) : data.ready.OUTLOOK || data.ready.GMAIL ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
            <p className="min-w-0 flex-1 basis-56 text-sm text-zinc-700">Choose a mailbox and say yes. 4DX can only send from it. It can&apos;t read your emails.</p>
            <div className="flex flex-wrap gap-2">
              {data.ready.GMAIL && (
                <Button variant={data.ready.OUTLOOK ? undefined : "primary"} onClick={() => linkMailbox("GMAIL")}>
                  Link Gmail
                </Button>
              )}
              {data.ready.OUTLOOK && (
                <Button variant="primary" onClick={() => linkMailbox("OUTLOOK")}>
                  Link Outlook
                </Button>
              )}
            </div>
          </div>
        ) : (
          <SetUp data={data} />
        )}
      </Card>
    </Section>
  );
}

/** Under a Gmail mailbox: the way over to the company's own. */
function Switch({ data }: { data: Data }) {
  const [steps, setSteps] = useState(false);
  if (data.ready.OUTLOOK)
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
        <p className="min-w-0 flex-1 basis-56 text-sm text-zinc-700">Outlook is ready. Switch, and emails come from your company mailbox. Gmail keeps sending until then.</p>
        <Button variant="primary" onClick={() => linkMailbox("OUTLOOK")}>
          Switch to Outlook
        </Button>
      </div>
    );
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="min-w-0 flex-1 basis-56 text-sm text-zinc-700">Gmail is fine for now. You can move to your company&apos;s Outlook any time.</p>
        <Button aria-expanded={steps} onClick={() => setSteps(!steps)}>
          {steps ? "Hide the steps" : "See how"}
        </Button>
      </div>
      {steps && (
        <div className="mt-4">
          <Steps kind="OUTLOOK" site={data.site} />
        </div>
      )}
    </div>
  );
}

function SetUp({ data }: { data: Data }) {
  const [kind, setKind] = useState<Kind>("OUTLOOK");
  return (
    <div className="space-y-4 p-5">
      <p className="text-sm text-zinc-700">{data.otherEmail ? "Emails go out through Resend for now." : "No emails go out yet."} Pick where they should come from:</p>
      <Segmented value={kind} onChange={setKind} options={[{ value: "OUTLOOK", label: "Company Outlook" }, { value: "GMAIL", label: "Gmail, for now" }]} />
      <Steps kind={kind} site={data.site} />
    </div>
  );
}

/** What someone does once, before there's a button to press. */
function Steps({ kind, site }: { kind: Kind; site: string }) {
  return (
    <div className="max-w-[65ch] space-y-3 text-sm text-zinc-700">
      {kind === "OUTLOOK" ? (
        <ol className="list-decimal space-y-2 pl-5">
          <li>In Microsoft Entra, open App registrations and add an app for your company only.</li>
          <li>
            Give it these two web addresses to come back to:
            <Copyable text={`${site}/api/outlook/callback`} />
            <Copyable text={`${site}/api/auth/callback/azure-ad`} />
          </li>
          <li>Under API permissions, add Mail.Send and User.Read (delegated).</li>
          <li>Put its client ID, client secret and tenant ID in the site&apos;s settings, as MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET and MICROSOFT_TENANT_ID.</li>
        </ol>
      ) : (
        <ol className="list-decimal space-y-2 pl-5">
          <li>In Google Cloud, make a project and turn on the Gmail API.</li>
          <li>Set up its sign-in screen for External users, then publish it. If you don&apos;t publish it, the link stops after 7 days.</li>
          <li>
            Make a client for a web application. Give it this address to come back to:
            <Copyable text={`${site}/api/gmail/callback`} />
          </li>
          <li>Put its client ID and client secret in the site&apos;s settings, as GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.</li>
        </ol>
      )}
      <p className="text-[13px] text-zinc-500">After that, {kind === "OUTLOOK" ? "an Outlook" : "a Gmail"} button shows up here.</p>
    </div>
  );
}

// ─── Letting an app in ──────────────────────────────────────────────────────

function Keys({ data, people }: { data: Data; people: Person[] }) {
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const remove = trpc.connections.removeKey.useMutation({ onSuccess: () => action.onSuccess("Key removed. It stopped working"), onError: action.onError });
  return (
    <Section
      tour="connect-keys"
      title="Let another app in"
      body="With a key, your CRM can add tasks and move goals here."
      action={
        <Button icon="key" onClick={() => setAdding(true)}>
          Make a key
        </Button>
      }
    >
      <Card>
        {data.keys.length === 0 ? (
          <p className="px-5 py-4 text-sm text-zinc-500">No keys yet. Make one when your CRM or another app needs to add tasks here.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.keys.map((k) => (
              <li key={k.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-900">
                    {k.name} <span className="font-normal text-zinc-400">ends in {k.hint}</span>
                  </p>
                  <p className="text-[13px] text-zinc-500">
                    Works as {k.user?.name ?? "nobody"} · {k.lastUsedAt ? `used ${fmtRelative(k.lastUsedAt)}` : "not used yet"}
                    {k.user?.deactivatedAt && <span className="text-amber-700"> · that account is switched off, so the key is too</span>}
                  </p>
                </div>
                <IconButton icon="delete" label={`Remove ${k.name}`} onClick={async () => { if (await ask({ title: `Remove the key “${k.name}”?`, body: "The app that uses it can't get in any more.", yes: "Remove", danger: true })) remove.mutate({ id: k.id }); }} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AddKey open={adding} onClose={() => setAdding(false)} people={people} site={data.site} />
    </Section>
  );
}

function AddKey({ open, onClose, people, site }: { open: boolean; onClose: () => void; people: Person[]; site: string }) {
  const [name, setName] = useState("");
  const [userId, setUserId] = useState("");
  const action = useAction();
  const add = trpc.connections.addKey.useMutation({ onSuccess: () => action.onSuccess("Key made"), onError: action.onError });
  const reset = add.reset;
  useEffect(() => {
    if (open) {
      setName("");
      setUserId("");
      reset();
    }
  }, [open, reset]);
  const key = add.data?.key;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={key ? "Copy the key now" : "Make a key"}
      savesAsYouGo={Boolean(key)}
      footer={
        key ? (
          <Button variant="primary" onClick={onClose}>I&apos;ve copied it</Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={add.isPending} why={name.trim().length < 2 ? "Say which app it's for first." : !userId && "Pick a person first."} onClick={() => add.mutate({ name: name.trim(), userId })}>
              Make key
            </Button>
          </>
        )
      }
    >
      {key ? (
        <div className="space-y-4 text-sm text-zinc-700">
          <p>You can&apos;t see it again after this. Treat it like a password.</p>
          <Copyable text={key} />
          <p>The app sends it with every call, to this address:</p>
          <Copyable text={`${site}/api/v1`} />
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Which app is it for?">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Our CRM" />
          </Field>
          <Field label="Who does it work as?" hint="The app can do what this person can do, under their name. Tip: add a person called “CRM” to the team whose goals it moves, and pick them.">
            <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">Pick a person</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <ErrorNote error={add.error} />
        </div>
      )}
    </Modal>
  );
}

// ─── Telling an app ─────────────────────────────────────────────────────────

function Apps({ data }: { data: Data }) {
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const remove = trpc.connections.removeHook.useMutation({ onSuccess: () => action.onSuccess("Removed"), onError: action.onError });
  const set = trpc.connections.setHook.useMutation({ onSuccess: (_, { active }) => action.onSuccess(active ? "Back on" : "Paused"), onError: action.onError });
  const test = trpc.connections.testHook.useMutation({ onSuccess: () => action.onSuccess("It arrived"), onError: action.onError });
  return (
    <Section
      tour="connect-apps"
      title="Tell another app"
      body="4DX sends a message to your CRM, or any other app, when something happens here."
      action={
        <Button icon="add" onClick={() => setAdding(true)}>
          Add an app
        </Button>
      }
    >
      <Card>
        {data.hooks.length === 0 ? (
          <p className="px-5 py-4 text-sm text-zinc-500">No apps yet. Add your CRM and it hears when a task is done or a goal moves.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.hooks.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-900">
                    {h.name}
                    {!h.active ? <Badge>Paused</Badge> : h.lastResult ? <Badge tone="amber">Not arriving</Badge> : h.lastAt ? <Badge tone="green">Working</Badge> : null}
                  </p>
                  <p className="truncate text-[13px] text-zinc-500">{h.url}</p>
                  <p className="text-[13px] text-zinc-500">{EVENTS.filter(([e]) => h.events.includes(e)).map(([, label]) => label).join(" · ")}</p>
                  {h.active && h.lastResult && (
                    <p className="mt-1 text-[13px] text-amber-700">
                      {h.lastResult}
                      {h.waiting > 0 && ` ${h.waiting} waiting. 4DX keeps trying.`}
                    </p>
                  )}
                </div>
                <Button size="sm" loading={test.isPending && test.variables.id === h.id} onClick={() => test.mutate({ id: h.id })}>
                  Test
                </Button>
                <Menu trigger={(toggle) => <IconButton icon="more_horiz" label="More" onClick={toggle} />}>
                  {(close) => (
                    <>
                      <MenuItem icon={h.active ? "pause" : "play_arrow"} onClick={() => { close(); set.mutate({ id: h.id, active: !h.active }); }}>
                        {h.active ? "Pause" : "Turn back on"}
                      </MenuItem>
                      <MenuItem icon="delete" danger onClick={async () => { close(); if (await ask({ title: `Remove ${h.name}?`, body: "4DX stops telling it things. Messages still waiting are lost.", yes: "Remove", danger: true })) remove.mutate({ id: h.id }); }}>
                        Remove
                      </MenuItem>
                    </>
                  )}
                </Menu>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AddApp open={adding} onClose={() => setAdding(false)} />
    </Section>
  );
}

function AddApp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<AppEvent[]>(["task.done", "goal.moved"]);
  const action = useAction();
  const add = trpc.connections.addHook.useMutation({ onSuccess: () => action.onSuccess("App added"), onError: action.onError });
  const reset = add.reset;
  useEffect(() => {
    if (open) {
      setName("");
      setUrl("");
      setEvents(["task.done", "goal.moved"]);
      reset();
    }
  }, [open, reset]);
  const secret = add.data?.secret;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={secret ? "Copy the secret now" : "Add an app"}
      savesAsYouGo={Boolean(secret)}
      footer={
        secret ? (
          <Button variant="primary" onClick={onClose}>I&apos;ve copied it</Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={add.isPending} why={name.trim().length < 2 ? "Give the app a name first." : !url.trim() ? "Paste its web address first." : events.length === 0 && "Tick at least one thing to tell it."} onClick={() => add.mutate({ name: name.trim(), url: url.trim(), events })}>
              Add
            </Button>
          </>
        )
      }
    >
      {secret ? (
        <div className="space-y-4 text-sm text-zinc-700">
          <p>The other app uses this to check that a message really came from 4DX. You can&apos;t see it again after this.</p>
          <Copyable text={secret} />
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Our CRM" />
          </Field>
          <Field label="Web address" hint="The other app gives you this. It's often called a webhook address.">
            <Input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          </Field>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-zinc-700">Tell it when</legend>
            <div className="space-y-1">
              {EVENTS.map(([e, label]) => (
                <label key={e} className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-zinc-800">
                  <input type="checkbox" className="size-4 accent-zinc-900" checked={events.includes(e)} onChange={() => setEvents((now) => (now.includes(e) ? now.filter((x) => x !== e) : [...now, e]))} />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[13px] text-zinc-500">This covers everyone&apos;s tasks and goals, so only add apps your company trusts.</p>
          </fieldset>
          <ErrorNote error={add.error} />
        </div>
      )}
    </Modal>
  );
}

function Copyable({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 py-1 pl-3 pr-1">
      <code className="min-w-0 flex-1 select-all break-all py-1 text-[13px] text-zinc-800">{text}</code>
      <button
        type="button"
        className="flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-200/60"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            toast("Couldn't copy. Select it and copy it yourself", "error");
          }
        }}
      >
        <Icon name={copied ? "check" : "content_copy"} className="text-[16px]" />
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
