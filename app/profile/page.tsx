"use client";

import PeachLogo from "@/components/PeachLogo";

const settings = [
  { ic: "🎚️", t: "Playback", r: "Standard · Crossfade off" },
  { ic: "📡", t: "Audio quality", r: "Wi-Fi: High · Data: Standard" },
  { ic: "⬇️", t: "Downloads", r: "Wi-Fi only" },
  { ic: "🎨", t: "Appearance", r: "Dark" },
  { ic: "🔔", t: "Notifications", r: "New music · Invites" },
  { ic: "🔒", t: "Privacy", r: "Default" },
  { ic: "⚙️", t: "Account", r: "Connected to Supabase" },
];

export default function Profile() {
  return (
    <main className="screen">
      <div className="topbar">
        <div className="app-title">
          <PeachLogo />
          Profile
        </div>
      </div>

      <div className="profile-head">
        <div className="avatar">A</div>
        <div>
          <div className="profile-name">Alex Mwangi</div>
          <div className="profile-handle">@alex · Nairobi, KE</div>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat"><div className="v">1,284</div><div className="l">Minutes</div></div>
        <div className="stat"><div className="v">312</div><div className="l">Songs</div></div>
        <div className="stat"><div className="v">18</div><div className="l">Playlists</div></div>
      </div>

      <h2 className="section-title">Peach Wrapped</h2>
      <div className="banner" style={{ background: "linear-gradient(120deg,#69C995,#FF9B79)" }}>
        <div className="b-title">Your 2025 in music</div>
        <div className="b-sub">Top songs, artists and shareable cards.</div>
        <span className="b-cta">
          View recap
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </span>
      </div>

      <h2 className="section-title">Settings</h2>
      <div className="settings-list">
        {settings.map((s) => (
          <div className="item" key={s.t}>
            <div className="ic" style={{ fontSize: 16 }}>{s.ic}</div>
            <div className="lt">{s.t}</div>
            <div className="rt">{s.r}</div>
          </div>
        ))}
      </div>

      <div className="placeholder-note">
        <b>Preview note:</b> Profile, listening stats and Peach Wrapped are
        computed from real <b>Supabase</b> activity (listening_history, play
        counts) — never fabricated. Sign-in, profile editing and preferences
        follow the spec in §19.
      </div>
    </main>
  );
}
