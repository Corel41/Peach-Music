"use client";

import React, {
  createContext,
  useContext,
  useRef,
  useState,
  useEffect,
  useCallback,
} from "react";
import { tracks, Track, getTrack } from "@/lib/mockData";

type PlayerState = {
  current: Track | null;
  isPlaying: boolean;
  queue: Track[];
  progress: number; // seconds
  positionInQueue: number;
  open: boolean;
  playTrack: (track: Track) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  setOpen: (v: boolean) => void;
};

const Ctx = createContext<PlayerState | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<Track | null>(null);
  const [isPlaying, setPlaying] = useState(false);
  const [queue, setQueue] = useState<Track[]>(tracks);
  const [pos, setPos] = useState(0);
  const [progress, setProgress] = useState(0);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  useEffect(() => {
    stop();
    if (isPlaying && current) {
      timer.current = setInterval(() => {
        setProgress((p) => {
          if (p + 1 >= (current?.duration ?? 0)) {
            // auto-advance
            setPos((i) => {
              const ni = i + 1;
              if (ni < queue.length) {
                setCurrent(queue[ni]);
                return ni;
              }
              setPlaying(false);
              return i;
            });
            return 0;
          }
          return p + 1;
        });
      }, 1000);
    }
    return stop;
  }, [isPlaying, current, queue]);

  const playTrack = useCallback((track: Track) => {
    setCurrent(track);
    const idx = queue.findIndex((t) => t.id === track.id);
    setPos(idx >= 0 ? idx : 0);
    setProgress(0);
    setPlaying(true);
  }, [queue]);

  const togglePlay = useCallback(() => {
    if (!current) {
      setCurrent(queue[0]);
      setPos(0);
      setProgress(0);
    }
    setPlaying((p) => !p);
  }, [current, queue]);

  const next = useCallback(() => {
    setPos((i) => {
      const ni = i + 1;
      if (ni < queue.length) {
        setCurrent(queue[ni]);
        setProgress(0);
        return ni;
      }
      setPlaying(false);
      return i;
    });
  }, [queue]);

  const prev = useCallback(() => {
    if (progress > 3) {
      setProgress(0);
      return;
    }
    setPos((i) => {
      const ni = Math.max(0, i - 1);
      setCurrent(queue[ni]);
      setProgress(0);
      return ni;
    });
  }, [progress, queue]);

  const seek = useCallback((sec: number) => setProgress(sec), []);

  return (
    <Ctx.Provider
      value={{
        current,
        isPlaying,
        queue,
        progress,
        positionInQueue: pos,
        open,
        playTrack,
        togglePlay,
        next,
        prev,
        seek,
        setOpen,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function usePlayer() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePlayer must be used within PlayerProvider");
  return c;
}
