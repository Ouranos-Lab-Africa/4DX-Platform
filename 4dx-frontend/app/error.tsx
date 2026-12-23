"use client";

import { useEffect } from "react";
import { Notice } from "@/lib/components/notice";
import { Button } from "@/lib/ui";

export default function ErrorPage({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Notice icon="error" title="Something went wrong" body="It's not something you did, and your work is safe. Trying again usually fixes it.">
      <Button onClick={() => unstable_retry()}>Try again</Button>
    </Notice>
  );
}
