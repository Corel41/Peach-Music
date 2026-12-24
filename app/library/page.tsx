"use client";

import PeachLogo from "@/components/PeachLogo";
import { MediaCard, TrackRow } from "@/components/MediaCard";
import { tracks, getTrack, collections, coverGradient } from "@/lib/mockData";

const favIds = ["t1", "t5", "t2", "t9"];
const historyIds = ["t3", "t7", "t11", "t6", "t8"];

export default function Library() {
  return (
    <main className="screen">
      <div className="topbar">
        <div className="app-title">
          <PeachLogo />
          Library
        </div>
        <button className="icon-btn" aria-label="Add">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>

      <h2 className="section-title">Favourites</h2>
      <div className="rail">
        {favIds.map((id) => {
          const t = getTrack(id)!;
          return <MediaCard key={id} track={t} />;
        })}
      </div>

      <h2 className="section-title">Your playlists</h2>
      <div className="tile-row">
        {collections.map((c) => (
          <div className="tile" key={c.id} style={{ background: c.accent }}>
            <div className="tile-art" style={{ background: coverGradient(c.seed) }} />
            <div className="tile-title">{c.title}</div>
            <div className="tile-sub">{c.subtitle}</div>
          </div>
        ))}
      </div>

      <h2 className="section-title">Downloaded</h2>
      <div className="list">
        {tracks.slice(0, 3).map((t) => (
          <TrackRow key={t.id} track={t} />
        ))}
      </div>

      <h2 className="section-title">Listening history</h2>
      <div className="list">
        {historyIds.map((id) => {
          const t = getTrack(id)!;
          return <TrackRow key={id} track={t} />;
        })}
      </div>

      <div className="placeholder-note">
        <b>Preview note:</b> Favourites, playlists, downloads and history are
        stored per-user in <b>Supabase</b> (favorites, playlists,
        playlist_songs, downloads, listening_history) and stay private to the
        owner — only the shared catalogue is public. Rows above are placeholders.
      </div>
    </main>
  );
}
