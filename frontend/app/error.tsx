"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

/** Shown instead of a page that crashed. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main role="alert" className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="max-w-md text-sm text-foreground/60">This page could not be shown. Your playlists are not changed.</p>
      <Button onClick={() => retry()}>Try again</Button>
      <Link href="/dashboard" className="text-sm underline">
        Back to my playlists
      </Link>
    </main>
  );
}
