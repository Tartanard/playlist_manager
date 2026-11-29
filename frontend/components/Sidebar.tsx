"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useApiData } from "@/hooks/useApiData";
import type { MetaPlaylist } from "@/types/playlist";

const link = "flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm hover:bg-foreground/10";
const current = "bg-accent/15 font-medium text-accent";

function NavLink({ href, count, children }: { href: string; count?: number; children: string }) {
  const active = usePathname() === href;
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={`${link} ${active ? current : ""}`}>
      <span className="truncate">{children}</span>
      {count !== undefined && <span className="shrink-0 text-xs text-muted tabular-nums">{count}</span>}
    </Link>
  );
}

/** Navigation of the application: the sets, the sources and the theme. A "Menu" button opens it on a phone. */
export function Sidebar() {
  const pathname = usePathname();
  const { status } = useSession();
  const { data, error, retry } = useApiData<{ playlists: MetaPlaylist[] }>(
    "/api/meta-playlists",
    status === "authenticated",
    "Could not load your sets.",
  );
  // open for this page only: following a link closes it
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  // the layout stays while pages change: read the sets again, one may have been created or deleted
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    if (status === "authenticated") retry();
  }, [pathname, status, retry]);

  return (
    <aside className="border-b border-line bg-surface md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <Link href="/" className="font-semibold tracking-tight">
          Playlist Finder
        </Link>
        <button
          type="button"
          onClick={() => setOpenOn(open ? null : pathname)}
          aria-expanded={open}
          className="rounded-lg border border-line-strong px-3 py-1 text-sm md:hidden"
        >
          Menu
        </button>
      </div>
      <div className={`${open ? "flex" : "hidden"} min-h-0 flex-1 flex-col gap-4 px-2 pb-3 md:flex`}>
        <nav aria-label="Main" className="flex flex-col gap-1">
          <NavLink href="/dashboard">Library</NavLink>
          <NavLink href="/sources">Sources</NavLink>
          <NavLink href="/downloads">Downloads</NavLink>
        </nav>

        <nav aria-label="Sets" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          <h2 className="px-3 text-xs font-semibold tracking-wider text-muted uppercase">Sets</h2>
          {error && <ErrorBanner error={error} onRetry={retry} />}
          <ul className="flex flex-col gap-1">
            {data?.playlists.map((set) => (
              <li key={set.id}>
                <NavLink href={`/meta/${set.id}`} count={set.trackCount}>
                  {set.name}
                </NavLink>
              </li>
            ))}
          </ul>
          {data?.playlists.length === 0 && <p className="px-3 text-sm text-muted">No set yet.</p>}
          <Link href="/meta/create" className={`${link} text-accent`}>
            + New set
          </Link>
        </nav>

        <div className="px-1">
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
