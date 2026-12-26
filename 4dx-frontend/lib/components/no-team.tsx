import Link from "next/link";
import { useMe } from "@/lib/app-state";
import { EmptyState } from "@/lib/ui";

/** For someone in no team. An Admin can put that right, so they get the way there. */
export function NoTeam({ body }: { body: string }) {
  const { data: me } = useMe();
  if (!me?.isAdmin) return <EmptyState icon="groups" title="You're not on a team yet" body={body} />;
  return (
    <EmptyState
      icon="groups"
      title="You're not on a team yet"
      body="Make a team in Admin, or add yourself to one that's there."
      action={
        <Link href="/dashboard/admin?tab=teams" className="inline-flex h-9 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700">
          Open teams
        </Link>
      }
    />
  );
}
