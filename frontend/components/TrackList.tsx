"use client";

import { List, type RowComponentProps } from "react-window";
import { TrackItem } from "@/components/TrackItem";
import type { PlaylistTracksResponse } from "@/types/playlist";

const ROW_HEIGHT = 56;

type RowProps = { tracks: PlaylistTracksResponse["tracks"] };

function Row({ index, style, ariaAttributes, tracks }: RowComponentProps<RowProps>) {
  const track = tracks[index];
  return (
    <div style={style} {...ariaAttributes}>
      <TrackItem track={track} number={track.position + 1} />
    </div>
  );
}

/** Virtualised list: only the visible rows are in the DOM, so long playlists stay fast. */
export function TrackList({ tracks }: RowProps) {
  return (
    <List
      rowComponent={Row}
      rowCount={tracks.length}
      rowHeight={ROW_HEIGHT}
      rowProps={{ tracks }}
      defaultHeight={600}
      style={{ height: `min(70vh, ${tracks.length * ROW_HEIGHT}px)` }}
      aria-label="Tracks"
    />
  );
}
