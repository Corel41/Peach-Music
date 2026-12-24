// Replaceable acquisition provider interface. No provider-specific code may
// leak outside this folder.

import { ConfigError } from "../config.ts";
import { AudiusProvider } from "./audius.ts";
import { FixtureProvider } from "./fixture.ts";

export type ProviderState =
  | { state: "in_progress" }
  | { state: "ready"; downloadUrl: string; expiresAt?: string }
  | { state: "failed"; code: string; detail: string };

export interface SongMetadata {
  title?: string;
  artistName?: string;
  albumTitle?: string | null;
  durationMs?: number | null;
  version?: "original" | "remix" | "live" | "remaster" | "edit" | "acoustic";
  externalId?: string;
  artworkUrl?: string | null;
  genre?: string | null;
  permalink?: string | null;
  license?: string | null;
  copyrightLine?: string | null;
}

export interface SubmitInput {
  sourceUrl: string;
  recordingKey: string;
  metadata: SongMetadata;
}

export interface DownloadResult {
  stream: ReadableStream<Uint8Array>;
  contentType: string | null;
}

export interface AcquisitionProvider {
  readonly slug: string;
  readonly allowedHosts: string[];
  submit(input: SubmitInput): Promise<{ providerJobId: string }>;
  poll(providerJobId: string): Promise<ProviderState>;
  download(downloadUrl: string, signal?: AbortSignal): Promise<DownloadResult>;
}

export class ProviderError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
  }
}

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}

export function createProvider(
  slug: string,
  env: Record<string, string | undefined>,
): AcquisitionProvider {
  switch (slug) {
    case "audius": {
      const apiKey = env.AUDIUS_API_KEY?.trim();
      if (!apiKey) {
        throw new ConfigError("Missing required environment variable: AUDIUS_API_KEY");
      }
      return new AudiusProvider({ apiKey });
    }
    case "fixture": {
      if (env.NODE_ENV !== "test") {
        throw new Error("The fixture provider is only available when NODE_ENV=test");
      }
      return new FixtureProvider();
    }
    default:
      throw new Error(`Unknown acquisition provider: ${slug}`);
  }
}
