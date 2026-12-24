// Original peach mark — silhouette + leaf, no generic music-note or copied branding.
export default function PeachLogo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path
        d="M16 6c-4.2 0-7 3.1-7 7.4 0 5.4 4.2 10.2 6.4 12.1.5.5 1.3.5 1.8 0C19.4 23.6 23 18.8 23 13.4 23 9.1 20.2 6 16 6Z"
        fill="var(--peach-orange)"
      />
      <path
        d="M16 8.2c-3 0-5 2.3-5 5.4 0 3.9 3 7.6 4.6 9.2.2.2.3.2.5 0 .3-.4.6-.9.9-1.4-1.6-1.6-2.8-3.7-2.8-6 0-2.6 1.7-4.5 3.8-4.8-.3-.2-.6-.4-1-.4Z"
        fill="var(--soft-peach)"
        opacity="0.85"
      />
      <path
        d="M16 6.2c.6-.9 1.8-1.3 2.9-1 .9.3 1.4 1.1 1.3 2-.1 1.2-1.1 2.2-2.4 2.3-1.6.2-3-.7-3.3-2.1-.2-1 .4-2 1.5-2.5Z"
        fill="var(--success)"
      />
    </svg>
  );
}
