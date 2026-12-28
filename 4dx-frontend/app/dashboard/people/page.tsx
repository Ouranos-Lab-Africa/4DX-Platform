"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useMe } from "@/lib/app-state";
import { openPerson, PeopleBar, SortTh, TeamBadges, TeamTabs } from "@/lib/components/people";
import { useHelpPage } from "@/lib/help/tour";
import { findPeople, roleLabel, seesTeam, sortPeople, type SortState } from "@/lib/people";
import { Avatar, Card, EmptyState, PageHeader, PageLoading } from "@/lib/ui";

/** Everyone in the company, for everyone. Press a person to see what you can do together. */
export default function PeoplePage() {
  useHelpPage("people");
  const { data: me } = useMe();
  const { data, isLoading, error } = trpc.people.list.useQuery(undefined, { staleTime: 60_000 });
  const [find, setFind] = useState("");
  const [sort, setSort] = useState<SortState>({ by: "name", down: false });
  if (error && !data) return <EmptyState icon="cloud_off" title="Couldn't load the people" body={error.message} />;
  if (isLoading || !data || !me) return <PageLoading />;
  const found = sortPeople(findPeople(data.people, find), sort);

  return (
    <div className="space-y-4">
      <PageHeader title="People" subtitle={`Everyone at ${me.org?.name ?? "your company"}`} actions={seesTeam(me) && <TeamTabs on="people" />} />
      <PeopleBar find={find} onFind={setFind} sort={sort} onSort={setSort} by={["name", "role", "team", "email"]} hint="Name, role, team or email" shown={found.length} total={data.people.length} />
      <Card data-tour="people-list">
        {found.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-zinc-600">Nobody matches “{find.trim()}”.</p>
        ) : (
          <table className="w-full text-sm max-lg:block">
            <thead className="max-lg:hidden">
              <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500">
                <SortTh by="name" sort={sort} onSort={setSort} className="pl-2">Person</SortTh>
                <SortTh by="role" sort={sort} onSort={setSort}>Role</SortTh>
                <SortTh by="team" sort={sort} onSort={setSort}>Teams</SortTh>
                <SortTh by="email" sort={sort} onSort={setSort}>Email</SortTh>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 max-lg:block">
              {found.map((p) => (
                <tr key={p.id} onClick={() => openPerson(p.id)} className="cursor-pointer hover:bg-zinc-50 max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-1.5 max-lg:px-4 max-lg:py-3 lg:[&>td]:py-2.5">
                  <td className="lg:pl-5 lg:pr-3">
                    <button onClick={(e) => { e.stopPropagation(); openPerson(p.id); }} className="flex items-center gap-2.5 text-left font-medium text-zinc-900">
                      <Avatar name={p.name} />
                      <span>
                        {p.name}
                        {p.id === me.id && <span className="font-normal text-zinc-500"> (you)</span>}
                      </span>
                    </button>
                  </td>
                  <td className="text-zinc-700 max-lg:text-[13px] lg:px-3">{roleLabel(p)}</td>
                  <td className="max-lg:col-span-2 max-lg:pl-10.5 lg:px-3">
                    <TeamBadges p={p} />
                  </td>
                  <td className="max-lg:col-span-2 max-lg:pl-10.5 max-lg:text-[13px] lg:px-3">
                    <a href={`mailto:${p.email}`} onClick={(e) => e.stopPropagation()} className="break-all text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline">
                      {p.email}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
