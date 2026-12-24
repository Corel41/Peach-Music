"use client";

import { usePlayer } from "./PlayerProvider";
import { coverGradient, Track } from "@/lib/mockData";

export function MediaCard({
  track,
  subtitle,
}: {
  track: Track;
  subtitle?: string;
}) {
  const { playTrack, current, isPlaying, togglePlay } = usePlayer();
  const isThis = current?.id === track.id;
  const isPlayingThis = isThis && isPlaying;

  return (
    <div className="card">
      <div
        className="art"
        style={{ background: coverGradient(track.seed) }}
        onClick={() => (isThis ? togglePlay() : playTrack(track))}
      >
        <PlayOverlay active={isPlayingThis} />
      </div>
      <div className="title">{track.title}</div>
      <div className="sub">{subtitle ?? track.artist}</div>
    </div>
  );
}

function PlayOverlay({ active }: { active: boolean }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "grid",
        placeItems: "center",
        background: "rgba(0,0,0,0.28)",
        opacity: 1,
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 999,
          background: "var(--peach-orange)",
          color: "#2a1410",
          display: "grid",
          placeItems: "center",
        }}
      >
        {active ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
        )}
      </div>
    </div>
  );
}

export function TrackRow({ track }: { track: Track }) {
  const { playTrack, current, isPlaying, togglePlay } = usePlayer();
  const isThis = current?.id === track.id;
  const isPlayingThis = isThis && isPlaying;

  return (
    <div className="row">
      <div
        className="art"
        style={{ background: coverGradient(track.seed) }}
        onClick={() => (isThis ? togglePlay() : playTrack(track))}
      />
      <div className="meta">
        <div className="t" style={isThis ? { color: "var(--peach-orange)" } : {}}>
          {track.title}
        </div>
        <div className="s">{track.artist}</div>
      </div>
      <button
        className={`play ${isPlayingThis ? "accent" : ""}`}
        onClick={() => (isThis ? togglePlay() : playTrack(track))}
        aria-label={isPlayingThis ? "Pause" : "Play"}
      >
        {isPlayingThis ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
        )}
      </button>
      <button className="more" aria-label="More">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
    </div>
  );
}
