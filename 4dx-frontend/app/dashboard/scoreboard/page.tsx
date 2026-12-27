"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { trpc } from "@/lib/trpc";
import { useActiveTeam, useMe } from "@/lib/app-state";
import { NoTeam } from "@/lib/components/no-team";
import { useHelpPage } from "@/lib/help/tour";
import { OrgBoardView, TeamBoardView } from "@/lib/components/boards";
import { PageHeader, PageLoading, Segmented, Select } from "@/lib/ui";

export default function ScoreboardPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Scoreboard />
    </Suspense>
  );
}

function Scoreboard() {
  const { data: me } = useMe();
  const params = useSearchParams();
  const { teamId: activeTeam, choose } = useActiveTeam(me, params.get("team"));
  const weeksAgo = params.get("week") === "last" ? 1 : 0;

  const showsCompany = params.get("scope") === "company" || (!params.get("team") && Boolean(me && (me.isOrgLeader || me.isAdmin)));
  useHelpPage(showsCompany ? "scoreboardCompany" : "scoreboardTeam");

  const canSeeCompany = Boolean(me && (me.isOrgLeader || me.isAdmin || me.leadsATeam));
  const seesAllTeams = Boolean(me && (me.isOrgLeader || me.isAdmin));
  const { data: org } = trpc.scoreboard.org.useQuery({ weeksAgo: 0 }, { enabled: seesAllTeams, staleTime: 60_000 });
  const { data: shown } = trpc.scoreboard.org.useQuery({ weeksAgo }, { enabled: showsCompany && canSeeCompany });

  if (!me) return <PageLoading />;

  const scopeParam = params.get("scope");
  const teamParam = params.get("team");
  const scope: string =
    scopeParam === "company" && canSeeCompany
      ? "company"
      : teamParam
        ? (activeTeam ?? "company")
        : seesAllTeams || (canSeeCompany && !activeTeam)
          ? "company"
          : (activeTeam ?? (canSeeCompany ? "company" : ""));

  const teamOptions = seesAllTeams ? (org?.teams ?? []).map((t) => ({ id: t.id, name: t.name })) : me.teams.map((t) => ({ id: t.id, name: t.name }));

  const go = (next: { scope?: string; week?: number }) => {
    const s = next.scope ?? scope;
    const w = next.week ?? weeksAgo;
    const q = new URLSearchParams();
    if (s === "company") q.set("scope", "company");
    else if (s) {
      q.set("team", s);
      if (me.teams.some((t) => t.id === s)) choose(s);
    }
    if (w) q.set("week", "last");
    replaceQuery(`/dashboard/scoreboard?${q.toString()}`);
  };

  const weekLabel = weeksAgo ? "Last week" : "This week";
  const scopeName = scope === "company" ? "Company" : teamOptions.find((t) => t.id === scope)?.name ?? "Team";

  return (
    <div>
      <PageHeader
        title="Progress"
        actionsTour="board-scope"
        subtitle={`${scopeName} · ${weekLabel}${shown?.range && scope === "company" ? ` (from ${shown.range.label})` : ""}`}
        actions={
          <>
            {(canSeeCompany || teamOptions.length > 1) && (
              <Select value={scope} onChange={(e) => go({ scope: e.target.value })} className="w-auto min-w-44">
                {canSeeCompany && <option value="company">Company</option>}
                {teamOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
            <Segmented
              value={weeksAgo ? "last" : "this"}
              onChange={(v) => go({ week: v === "last" ? 1 : 0 })}
              options={[
                { value: "this", label: "This week" },
                { value: "last", label: "Last week" },
              ]}
            />
          </>
        }
      />
      {scope === "company" ? (
        <OrgBoardView weeksAgo={weeksAgo} onOpenTeam={(id) => go({ scope: id })} />
      ) : scope ? (
        <TeamBoardView key={scope} teamId={scope} weeksAgo={weeksAgo} />
      ) : (
        <NoTeam body="Once an Admin adds you to a team, its progress shows up here." />
      )}
    </div>
  );
}
