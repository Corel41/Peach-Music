// Mock data for the Peach Music preview.
// In production this comes from the Supabase central catalogue (see README §8, §22).
// These entries are clearly placeholders for demonstration only.

export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  seed: number; // drives generated cover gradient
};

export const tracks: Track[] = [
  { id: "t1", title: "Sunset Boulevard", artist: "Lavi Mwangi", album: "Coastal", duration: 213, seed: 11 },
  { id: "t2", title: "Nairobi Nights", artist: "Sauti Soul", album: "City Lights", duration: 198, seed: 27 },
  { id: "t3", title: "Mango Skies", artist: "Amani", album: "Tropical", duration: 241, seed: 5 },
  { id: "t4", title: "River Stone", artist: "The Baobabs", album: "Savanna", duration: 187, seed: 42 },
  { id: "t5", title: "Lantern", artist: "Zara K", album: "Glow", duration: 226, seed: 19 },
  { id: "t6", title: "Highland Drift", artist: "Kiliman", album: "Peaks", duration: 204, seed: 33 },
  { id: "t7", title: "Paper Planes", artist: "Jah P", album: "Echoes", duration: 219, seed: 8 },
  { id: "t8", title: "Velvet Morning", artist: "Nuru", album: "Soft", duration: 233, seed: 51 },
  { id: "t9", title: "Copper Sun", artist: "Lavi Mwangi", album: "Coastal", duration: 195, seed: 23 },
  { id: "t10", title: "Slow Tide", artist: "Amani", album: "Tropical", duration: 248, seed: 14 },
  { id: "t11", title: "Neon Market", artist: "Sauti Soul", album: "City Lights", duration: 176, seed: 38 },
  { id: "t12", title: "Gold Leaf", artist: "Zara K", album: "Glow", duration: 212, seed: 6 },
];

export const getTrack = (id: string) => tracks.find((t) => t.id === id);

export const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return { hello: "Good morning", line: "Start your day with something fresh." };
  if (h < 18) return { hello: "Good afternoon", line: "A little music for the midday." };
  return { hello: "Good evening", line: "Wind down with your favourites." };
};

// Playlist / collection tiles
export const collections = [
  { id: "c1", title: "Peach Flow", subtitle: "Your daily mix", seed: 12, accent: "linear-gradient(135deg,#FF9B79,#F47759)" },
  { id: "c2", title: "Discover Weekly", subtitle: "New for you", seed: 30, accent: "linear-gradient(135deg,#A4A4AE,#70707B)" },
  { id: "c3", title: "Kenyan Hits", subtitle: "Trending locally", seed: 21, accent: "linear-gradient(135deg,#69C995,#24242C)" },
  { id: "c4", title: "Chill Evening", subtitle: "Made for you", seed: 7, accent: "linear-gradient(135deg,#FFC3A9,#F47759)" },
];

export const recent = ["t1", "t5", "t9", "t3", "t11", "t7"];
export const madeForYou = ["t2", "t8", "t6", "t10", "t4", "t12"];

export const genres = ["Afrobeat", "Bongo", "Gospel", "Genge", "Rhumba", "Taarab", "Benga", "House"];
export const trendingSearches = ["Sauti Soul", "New Afrobeat", "Lavi Mwangi", "Chill lo-fi", "Kenyan gospel"];
export const searchHistory = ["Nairobi Nights", "Mango Skies", "Zara K", "Peak playlist"];

// Cover gradient from a numeric seed — stands in for R2-hosted artwork.
export function coverGradient(seed: number): string {
  const h1 = (seed * 47) % 360;
  const h2 = (h1 + 40) % 360;
  return `linear-gradient(135deg, hsl(${h1} 70% 62%), hsl(${h2} 65% 48%))`;
}

export function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
