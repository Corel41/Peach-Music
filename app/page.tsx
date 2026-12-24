"use client";

import { useEffect, useState } from "react";
import PeachLogo from "@/components/PeachLogo";
import { MediaCard, TrackRow } from "@/components/MediaCard";
import {
  tracks,
  getTrack,
  greeting,
  collections,
  recent,
  madeForYou,
  coverGradient,
} from "@/lib/mockData";

export default function Home() {
  const [g, setG] = useState({ hello: "Hello", line: "" });
  useEffect(() => setG(greeting()), []);

  return (
    <main className="screen">
      <div className="topbar">
        <div className="app-title">
          <PeachLogo />
          Peach<span className="brand-dot"> Music</span>
        </div>
        <button className="icon-btn" aria-label="Notifications">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        </button>
      </div>

      <div className="greeting">{g.hello}</div>
      <div className="sub-greeting">{g.line}</div>

      <div className="banner">
        <div className="b-title">Peach Flow is ready</div>
        <div className="b-sub">Continuous personalised listening, just for you.</div>
        <span className="b-cta">
          Start flow
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
        </span>
      </div>

      <h2 className="section-title">Made for you</h2>
      <div className="rail">
        {madeForYou.map((id) => {
          const t = getTrack(id)!;
          return <MediaCard key={id} track={t} />;
        })}
      </div>

      <h2 className="section-title">Recently played</h2>
      <div className="rail">
        {recent.map((id) => {
          const t = getTrack(id)!;
          return <MediaCard key={id} track={t} subtitle={t.album} />;
        })}
      </div>

      <h2 className="section-title">Your collections</h2>
      <div className="tile-row">
        {collections.map((c) => (
          <div className="tile" key={c.id} style={{ background: c.accent }}>
            <div className="tile-art" style={{ background: coverGradient(c.seed) }} />
            <div className="tile-title">{c.title}</div>
            <div className="tile-sub">{c.subtitle}</div>
          </div>
        ))}
      </div>

      <h2 className="section-title">
        Popular in Kenya <span className="see-all">See all</span>
      </h2>
      <div className="list">
        {tracks.slice(0, 6).map((t) => (
          <TrackRow key={t.id} track={t} />
        ))}
      </div>

      <div className="placeholder-note">
        <b>Preview note:</b> All tracks, artwork and stats shown here are local
        placeholders. The real app pulls from the <b>Supabase</b> central
        catalogue (songs, albums, audio_assets) with artwork served from
        Cloudflare R2, exactly as the product spec defines.
      </div>
    </main>
  );
}
