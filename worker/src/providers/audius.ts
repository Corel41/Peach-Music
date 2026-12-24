// Audius acquisition provider. Endpoints and rules: docs/providers/audius.md.
// The adapter never bypasses a gate: no wallet signature, no alternate node URL,
// and never the stream endpoint as a download source.

import {
  ProviderError,
  type AcquisitionProvider,
  type DownloadResult,
  type ProviderState,
  type SubmitInput,
} from "./provider.ts";

const API_BASE = "https://api.audius.co/v1";
const API_ORIGIN = "https://api.audius.co";
export const AUDIUS_ALLOWED_HOSTS = ["audius.co", "www.audius.co"];

export interface AudiusTrack {
  id?: string;
  title?: string;
  duration?: number;
  permalink?: string;
  artwork?: Record<string, string> | null;
  genre?: string | null;
  mood?: string | null;
  user?: { name?: string; handle?: string } | null;
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  is_downloadable?: boolean;
  is_download_gated?: boolean;
  is_available?: boolean;
  allowed_api_keys?: string[] | null;
  license?: string | null;
  copyright_line?: string | null;
}

export interface AudiusProviderOptions {
  apiKey: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  retryBaseMs?: number;
}

type FlagCheck = { ok: true } | { ok: false; code: string; detail: string };

// Flag check order from docs/providers/audius.md.
export function checkTrackFlags(track: AudiusTrack, apiKey: string): FlagCheck {
  if (track.is_available !== true) {
    return { ok: false, code: "unavailable", detail: "track is not available" };
  }
  if (track.is_streamable !== true || track.is_stream_gated === true) {
    return { ok: false, code: "not_streamable", detail: "track is not streamable" };
  }
  if (track.is_downloadable !== true || track.is_download_gated === true) {
    return { ok: false, code: "not_downloadable", detail: "track is not downloadable" };
  }
  if (
    Array.isArray(track.allowed_api_keys) &&
    track.allowed_api_keys.length > 0 &&
    !track.allowed_api_keys.includes(apiKey)
  ) {
    return {
      ok: false,
      code: "api_key_not_allowed",
      detail: "the API key is not allowed for this track",
    };
  }
  return { ok: true };
}

// Map Audius API error bodies ({code, error}) to stable worker error codes.
export function mapAudiusError(status: number, bodyText: string): { code: string; message: string } {
  let apiCode: number | undefined;
  let apiError = "";
  try {
    const parsed = JSON.parse(bodyText) as { code?: unknown; error?: unknown };
    if (typeof parsed.code === "number") apiCode = parsed.code;
    if (typeof parsed.error === "string") apiError = parsed.error;
  } catch {
    // Not JSON: keep the raw text out of logs and use the status code.
  }
  const effectiveStatus = typeof apiCode === "number" ? apiCode : status;
  if (effectiveStatus === 400 && /invalid trackid/i.test(apiError)) {
    return { code: "not_found", message: apiError };
  }
  if (effectiveStatus === 404 && /not downloadable/i.test(apiError)) {
    return { code: "not_downloadable", message: apiError };
  }
  if (effectiveStatus === 403 && /not streamable/i.test(apiError)) {
    return { code: "not_streamable", message: apiError };
  }
  if (effectiveStatus === 429 || effectiveStatus >= 500) {
    return { code: "provider_unavailable", message: apiError || `Audius returned ${status}` };
  }
  return { code: "provider_error", message: apiError || `Audius returned ${status}` };
}

const TRACK_LOCATION_RE = /^(?:https:\/\/api\.audius\.co)?\/v1\/tracks\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/;
const DOWNLOAD_PATH_RE = /^\/v1\/tracks\/[^/]+\/download$/;

export class AudiusProvider implements AcquisitionProvider {
  readonly slug = "audius";
  readonly allowedHosts = AUDIUS_ALLOWED_HOSTS;

  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxRetries: number;
  private readonly retryBaseMs: number;

  constructor(options: AudiusProviderOptions) {
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.maxRetries = options.maxRetries ?? 2;
    this.retryBaseMs = options.retryBaseMs ?? 250;
  }

  private authHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
  }

  async submit(input: SubmitInput): Promise<{ providerJobId: string }> {
    const trackId = await this.resolveTrackId(input.sourceUrl);
    const track = await this.getTrack(trackId);
    const check = checkTrackFlags(track, this.apiKey);
    if (!check.ok) {
      throw new ProviderError(check.code, check.detail);
    }
    return { providerJobId: trackId };
  }

  async poll(providerJobId: string): Promise<ProviderState> {
    let track: AudiusTrack;
    try {
      track = await this.getTrack(providerJobId);
    } catch (error) {
      if (error instanceof ProviderError) {
        return { state: "failed", code: error.code, detail: error.message };
      }
      throw error;
    }
    const check = checkTrackFlags(track, this.apiKey);
    if (!check.ok) {
      return { state: "failed", code: check.code, detail: check.detail };
    }
    return {
      state: "ready",
      downloadUrl: `${API_BASE}/tracks/${encodeURIComponent(providerJobId)}/download`,
    };
  }

  async download(downloadUrl: string, signal?: AbortSignal): Promise<DownloadResult> {
    let parsed: URL;
    try {
      parsed = new URL(downloadUrl);
    } catch {
      throw new ProviderError("invalid_download_url", "download URL is not valid");
    }
    if (parsed.origin !== API_ORIGIN || !DOWNLOAD_PATH_RE.test(parsed.pathname)) {
      throw new ProviderError(
        "invalid_download_url",
        "download URL is not an Audius track download endpoint",
      );
    }

    const response = await this.fetchImpl(downloadUrl, {
      method: "GET",
      redirect: "follow",
      signal,
      headers: this.authHeaders(),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const mapped = mapAudiusError(response.status, text);
      throw new ProviderError(mapped.code, mapped.message);
    }
    if (!response.body) {
      throw new ProviderError("provider_error", "Audius returned an empty download body");
    }
    return {
      stream: response.body,
      contentType: response.headers.get("content-type"),
    };
  }

  private async resolveTrackId(sourceUrl: string): Promise<string> {
    let parsed: URL;
    try {
      parsed = new URL(sourceUrl);
    } catch {
      throw new ProviderError("unsupported_source", "source URL is not valid");
    }
    if (parsed.protocol !== "https:" || !this.allowedHosts.includes(parsed.hostname.toLowerCase())) {
      throw new ProviderError("unsupported_source", "source URL is not an Audius URL");
    }

    const response = await this.fetchImpl(
      `${API_BASE}/resolve?url=${encodeURIComponent(sourceUrl)}`,
      { method: "GET", redirect: "manual", headers: this.authHeaders() },
    );
    if (response.status >= 300 && response.status < 400) {
      const location = (response.headers.get("location") ?? "").trim();
      const match = TRACK_LOCATION_RE.exec(location);
      if (!match || !match[1]) {
        throw new ProviderError("unsupported_source", "source URL did not resolve to an Audius track");
      }
      return match[1];
    }
    if (response.status === 429 || response.status >= 500) {
      throw new ProviderError("provider_unavailable", `Audius resolve returned ${response.status}`);
    }
    throw new ProviderError("unsupported_source", `Audius resolve returned ${response.status}`);
  }

  private async getTrack(trackId: string): Promise<AudiusTrack> {
    const url = `${API_BASE}/tracks/${encodeURIComponent(trackId)}`;
    let response: Response | null = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      response = await this.fetchImpl(url, { method: "GET", headers: this.authHeaders() });
      if (response.status !== 429 && response.status < 500) break;
      if (attempt < this.maxRetries) {
        await response.text().catch(() => "");
        await this.sleep(this.retryBaseMs * 2 ** attempt);
      }
    }
    if (!response) {
      throw new ProviderError("provider_unavailable", "Audius did not respond");
    }
    const text = await response.text();
    if (!response.ok) {
      const mapped = mapAudiusError(response.status, text);
      throw new ProviderError(mapped.code, mapped.message);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ProviderError("provider_error", "Audius returned invalid JSON");
    }
    const data = (parsed as { data?: unknown }).data;
    const track = Array.isArray(data) ? data[0] : data;
    if (!track || typeof track !== "object") {
      throw new ProviderError("not_found", "Audius track not found");
    }
    return track as AudiusTrack;
  }
}
