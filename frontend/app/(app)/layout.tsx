import { Suspense, type ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";

/** Pages of the application, next to the sidebar. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      {/* usePathname suspends on pages with an id: keep the rest prerendered */}
      <Suspense fallback={<div className="border-r border-line bg-surface md:w-60 md:shrink-0" />}>
        <Sidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
