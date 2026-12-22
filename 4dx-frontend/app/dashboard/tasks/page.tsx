"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMe } from "@/lib/app-state";
import { PageLoading } from "@/lib/ui";

/** Tasks live on /dashboard now. Links in older notifications and emails still land here. */
export default function OldTasksPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Forward />
    </Suspense>
  );
}

function Forward() {
  const params = useSearchParams();
  const router = useRouter();
  const { data: me } = useMe();
  useEffect(() => {
    if (!me) return;
    const q = new URLSearchParams();
    const view = params.get("view");
    const everyone = me.isOrgLeader ? "all" : "team";
    if (view === "blocked" || view === "team" || view === "all") q.set("who", everyone);
    if (view === "blocked") q.set("show", "stuck");
    if (view === "sent") q.set("who", "given");
    if (view === "person" && params.get("person")) q.set("who", params.get("person")!);
    if (params.get("done") === "1") q.set("show", "done");
    for (const k of ["task", "new", "help"]) if (params.get(k)) q.set(k, params.get(k)!);
    router.replace(q.size ? `/dashboard?${q}` : "/dashboard");
  }, [me, params, router]);
  return <PageLoading />;
}
