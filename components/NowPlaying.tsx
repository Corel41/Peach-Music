"use client";

import { usePlayer } from "./PlayerProvider";
import { coverGradient, fmt } from "@/lib/mockData";

export default function NowPlaying() {
  const {
    current,
    isPlaying,
    progress,
    togglePlay,
    next,
    prev,
    seek,
    setOpen,
  } = usePlayer();

  if (!current) return null;

  const pct = Math.min(100, (progress / current.duration) * 100);

  return (
    <div className="nowplaying" onClick={() => setOpen(false)}>
      <div className="np-header" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <span className="label">Now Playing</span>
        <button className="icon-btn" aria-label="More" onClick={(e) => e.stopPropagation()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
        </button>
      </div>

      <div className="np-art" style={{ background: coverGradient(current.seed) }} onClick={(e) => e.stopPropagation()} />

      <div onClick={(e) => e.stopPropagation()}>
        <div className="np-title">{current.title}</div>
        <div className="np-artist">{current.artist}</div>

        <div
          className="np-progress"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            seek(Math.round(x * current.duration));
          }}
        >
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="np-time">
          <span>{fmt(progress)}</span>
          <span>{fmt(current.duration)}</span>
        </div>

        <div className="np-controls">
          <button className="side" aria-label="Shuffle" onClick={() => {}}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h4v4" /><path d="M4 20 20 4" /><path d="M4 4l4 0 12 12v4" /></svg>
          </button>
          <button className="side" aria-label="Previous" onClick={prev}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5v14l9-7zM17 5h2v14h-2z" /></svg>
          </button>
          <button className="main" aria-label={isPlaying ? "Pause" : "Play"} onClick={togglePlay}>
            {isPlaying ? (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
            ) : (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            )}
          </button>
          <button className="side" aria-label="Next" onClick={next}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor"><path d="M15 5v14l-9-7zM5 5h2v14H5z" /></svg>
          </button>
          <button className="side" aria-label="Repeat" onClick={() => {}}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 2l4 4-4 4" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></svg>
          </button>
        </div>

        <div className="np-extra">
          <button aria-label="Lyrics" onClick={() => {}}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h10M4 18h14" /></svg>
          </button>
          <button aria-label="Favourite" onClick={() => {}}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-4.4-9.3-8.3C1.2 9.7 2.4 6 5.6 6 7.6 6 9 7.3 12 10c3-2.7 4.4-4 6.4-4 3.2 0 4.4 3.7 2.9 6.7C19 16.6 12 21 12 21z" /></svg>
          </button>
          <button aria-label="Queue" onClick={() => {}}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
          </button>
          <button aria-label="Devices" onClick={() => {}}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}
