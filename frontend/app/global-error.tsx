"use client";

/** Last resort, when the root layout itself crashed: it has no global styles, so it uses its own. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ colorScheme: "light dark", fontFamily: "Arial, sans-serif", textAlign: "center", padding: "4rem 1rem" }}>
        <title>Playlist Finder</title>
        <h1>Something went wrong</h1>
        <button type="button" onClick={() => retry()}>
          Try again
        </button>
      </body>
    </html>
  );
}
