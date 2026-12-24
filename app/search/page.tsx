"use client";

import { useState } from "react";
import PeachLogo from "@/components/PeachLogo";
import { TrackRow } from "@/components/MediaCard";
import {
  tracks,
  getTrack,
  genres,
  trendingSearches,
  searchHistory,
} from "@/lib/mockData";

export default function Search() {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const results = query
    ? tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          t.artist.toLowerCase().includes(query) ||
          t.album.toLowerCase().includes(query)
      )
    : [];

  return (
    <main className="screen">
      <div className="topbar">
        <div className="app-title">
          <PeachLogo />
          Search
        </div>
      </div>

      <div className="search-box">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
        <input
          autoFocus
          placeholder="Songs, artists, albums"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {q && (
          <button onClick={() => setQ("")} aria-label="Clear">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        )}
      </div>

      {!query && (
        <>
          <h2 className="section-title" style={{ marginBottom: 10 }}>Recent searches</h2>
          <div style={{ marginBottom: 8 }}>
            {searchHistory.map((s) => (
              <span className="history-chip" key={s} onClick={() => setQ(s)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg>
                {s}
              </span>
            ))}
          </div>

          <h2 className="section-title" style={{ marginBottom: 10 }}>Browse genres</h2>
          <div className="chips" style={{ marginBottom: 18 }}>
            {genres.map((g) => (
              <button className="chip" key={g} onClick={() => setQ(g)}>{g}</button>
            ))}
          </div>

          <h2 className="section-title" style={{ marginBottom: 10 }}>Trending now</h2>
          <div className="chips">
            {trendingSearches.map((s) => (
              <button className="chip" key={s} onClick={() => setQ(s)}>{s}</button>
            ))}
          </div>
        </>
      )}

      {query && (
        <>
          <h2 className="section-title" style={{ marginBottom: 6 }}>
            Results {results.length > 0 && <span className="see-all">{results.length}</span>}
          </h2>
          {results.length === 0 ? (
            <div style={{ padding: "30px 4px", textAlign: "center", color: "var(--text-secondary)" }}>
              <div style={{ fontSize: 40, marginBottom: 8 }}>🍑</div>
              <div style={{ fontWeight: 600 }}>No matches in the catalogue yet</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                In the live app, a missing track triggers a central acquisition job.
              </div>
            </div>
          ) : (
            <div className="list">
              {results.map((t) => (
                <TrackRow key={t.id} track={t} />
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
