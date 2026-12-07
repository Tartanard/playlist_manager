"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Button } from "@/components/ui/Button";
import { Downloaded, NotFound, SourceRemoved } from "@/components/TrackMarkers";
import { TrackItem } from "@/components/TrackItem";
import { displayTrack, isMissingFile, trackKey, type MetaTrack } from "@/lib/metaTracks";

type Props = {
  tracks: MetaTrack[];
  soundcloudLoading: boolean;
  /** a change is being saved */
  busy: boolean;
  onMove: (track: MetaTrack, position: number, tracks: MetaTrack[]) => void;
  onRemove: (track: MetaTrack) => void;
};

type RowProps = Pick<Props, "soundcloudLoading" | "busy" | "onRemove"> & { track: MetaTrack };

function Row({ track, soundcloudLoading, busy, onRemove }: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: trackKey(track),
    disabled: busy,
  });
  const shown = displayTrack(track, soundcloudLoading);

  return (
    <li
      ref={setNodeRef}
      // vertical moves only
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
      className={`flex items-center bg-background ${isDragging ? "relative z-10 shadow-lg" : ""}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move ${shown.title}`}
        className="h-14 w-8 shrink-0 cursor-grab touch-none text-muted active:cursor-grabbing"
      >
        ⠿
      </button>
      <div className="min-w-0 flex-1">
        <TrackItem track={shown} showPlatform>
          {isMissingFile(track) && <NotFound />}
          {track.sourceRemoved && <SourceRemoved />}
          {track.download && <Downloaded download={track.download} />}
          <Button size="sm" variant="outline" onClick={() => onRemove(track)} disabled={busy} aria-label={`Remove ${shown.title}`}>
            ×
          </Button>
        </TrackItem>
      </div>
    </li>
  );
}

/** Tracks that can be dragged by their handle (or moved with the keyboard: space, arrows, space). */
export function SortableTracks({ tracks, soundcloudLoading, busy, onMove, onRemove }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const keys = tracks.map(trackKey);
  const title = (key: string | number) => tracks[keys.indexOf(String(key))]?.title ?? "the track";
  const place = (key: string | number) => `position ${keys.indexOf(String(key)) + 1} of ${keys.length}`;

  // what screen readers say: titles and positions rather than internal ids
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${title(active.id)}, ${place(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${title(active.id)} is at ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${title(active.id)} dropped at ${place(over.id)}.` : undefined),
    onDragCancel: ({ active }) => `Move of ${title(active.id)} cancelled.`,
  };

  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = keys.indexOf(String(active.id));
    const to = keys.indexOf(String(over.id));
    if (from >= 0 && to >= 0) onMove(tracks[from], to, arrayMove(tracks, from, to));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd} accessibility={{ announcements }}>
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        <ol>
          {tracks.map((track) => (
            <Row
              key={trackKey(track)}
              track={track}
              soundcloudLoading={soundcloudLoading}
              busy={busy}
              onRemove={onRemove}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
