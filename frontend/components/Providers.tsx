"use client";

import { SessionProvider } from "next-auth/react";
import { useSyncExternalStore, type ReactNode } from "react";
import { Toaster } from "sonner";
import { resolvedTheme, subscribeTheme } from "@/lib/theme";

export function Providers({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, resolvedTheme, () => "light" as const);

  return (
    <SessionProvider>
      {children}
      <Toaster theme={theme} position="bottom-center" richColors closeButton />
    </SessionProvider>
  );
}
