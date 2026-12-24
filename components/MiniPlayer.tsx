"use client";

import { usePlayer } from "./PlayerProvider";
import { coverGradient, fmt } from "@/lib/mockData";

export default function MiniPlayer() {
  const { current, isPlaying, progress, togglePlay, setOpen } = usePlayer();
  if (!current) return null;

  const pct = Math.min(100, (progress / current.duration) * 100);

  return (
    <div className="mini-player" onClick={() => setOpen(true)}>
      <div className="mini-progress">
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="art" style={{ background: coverGradient(current.seed) }} />
      <div className="meta">
        <div className="t">{current.title}</div>
        <div className="s">{current.artist}</div>
      </div>
      <button
        className="ctrl"
        onClick={(e) => {
          e.stopPropagation();
          togglePlay();
        }}
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        {isPlaying ? <PauseIcon /> : <PlayIcon />}
      </button>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
  );
}
function PauseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
  );
}
