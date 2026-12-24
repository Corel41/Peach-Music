// Storage adapter interface. The worker talks to S3-compatible storage only
// through ObjectStorage; R2Storage is the production implementation.

export type AudioExtension = "mp3" | "m4a" | "flac" | "ogg" | "wav";

export interface PutResult {
  etag: string;
  sizeBytes: number;
}

export interface HeadResult {
  exists: boolean;
  sizeBytes?: number;
}

export interface ObjectStorage {
  putObject(
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    contentType: string,
  ): Promise<PutResult>;
  headObject(key: string): Promise<HeadResult>;
  deleteObject(key: string): Promise<void>;
  signGetUrl(key: string, expiresSeconds: number): Promise<string>;
}

function assertSafeSegment(value: string, name: string): void {
  if (!value || value === "." || value === ".." || /[\\/?#]/.test(value)) {
    throw new Error(`Invalid storage path segment for ${name}`);
  }
}

// audio/original/{assetId}/{checksum}.{ext}
export function originalAudioKey(assetId: string, checksum: string, extension: AudioExtension): string {
  assertSafeSegment(assetId, "assetId");
  assertSafeSegment(checksum, "checksum");
  return `audio/original/${assetId}/${checksum}.${extension}`;
}

// temporary/{jobId}/{name}
export function temporaryKey(jobId: string, name: string): string {
  assertSafeSegment(jobId, "jobId");
  assertSafeSegment(name, "name");
  return `temporary/${jobId}/${name}`;
}
