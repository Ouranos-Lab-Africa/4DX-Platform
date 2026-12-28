"use client";

import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useMe } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import { chooseTheme, useTheme, type Theme } from "@/lib/theme";
import { ORG_ROLE_LABEL, TEAM_ROLE_LABEL } from "@/lib/format";
import { Button, Card, ErrorNote, Field, Input, PageHeader, PageLoading, SectionTitle, Segmented, toast } from "@/lib/ui";

export default function SettingsPage() {
  useHelpPage("settings");
  const { data: me } = useMe();
  const theme = useTheme((s) => s.theme);
  const pressed = useRef<{ x: number; y: number } | undefined>(undefined);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const change = trpc.auth.changePassword.useMutation({
    onSuccess: () => {
      toast("Password changed");
      setCurrent("");
      setNext("");
      setConfirm("");
    },
  });
  if (!me) return <PageLoading />;
  const mismatch = confirm.length > 0 && next !== confirm;

  return (
    <div className="max-w-xl space-y-8">
      <PageHeader title="Account settings" />
      <section data-tour="settings-you">
        <SectionTitle>You</SectionTitle>
        <Card className="space-y-2 p-5 text-sm">
          <p><span className="text-zinc-500">Name:</span> {me.name}</p>
          <p><span className="text-zinc-500">Email:</span> {me.email}</p>
          <p><span className="text-zinc-500">Role:</span> {me.orgRole ? ORG_ROLE_LABEL[me.orgRole] : "—"}</p>
          {me.teams.length > 0 && (
            <p>
              <span className="text-zinc-500">Teams:</span> {me.teams.map((t) => `${t.name} (${TEAM_ROLE_LABEL[t.role]})`).join(", ")}
            </p>
          )}
        </Card>
      </section>
      <section id="theme" className="scroll-mt-16" data-tour="settings-theme">
        <SectionTitle>Preferred theme</SectionTitle>
        <Card className="space-y-3 p-5" onPointerDown={(e) => (pressed.current = { x: e.clientX, y: e.clientY })}>
          <Segmented<Theme>
            value={theme}
            onChange={(t) => chooseTheme(t, pressed.current)}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "device", label: "Same as my device" },
            ]}
          />
          <p className="text-[13px] text-zinc-500">Light is black on white. Dark is white on black. It&apos;s kept on this device only.</p>
        </Card>
      </section>
      <section id="password" className="scroll-mt-16" data-tour="settings-password">
        <SectionTitle>Change password</SectionTitle>
        <Card className="p-5">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!mismatch) change.mutate({ currentPassword: current, newPassword: next });
            }}
          >
            <Field label="Current password">
              <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </Field>
            <Field label="New password" hint="At least 8 characters.">
              <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
            <Field label="Repeat new password" hint={mismatch ? <span className="text-amber-800">The two new passwords aren&apos;t the same. Type this one again.</span> : undefined}>
              <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            <ErrorNote error={change.error} />
            <Button type="submit" variant="primary" loading={change.isPending} why={!current ? "Type your current password first." : next.length < 8 ? "The new password needs 8 characters or more." : (mismatch || !confirm) && "Type the new password again, exactly the same."}>
              Change password
            </Button>
          </form>
        </Card>
      </section>
    </div>
  );
}
