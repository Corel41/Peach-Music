// In-memory ObjectStorage for tests.

import { createHash } from "node:crypto";

import type { HeadResult, ObjectStorage, PutResult } from "./object_storage.ts";

export interface StoredObject {
  bytes: Uint8Array;
  contentType: string;
  etag: string;
}

export class MemoryStorage implements ObjectStorage {
  readonly objects = new Map<string, StoredObject>();
  putCalls = 0;
  deleteCalls = 0;
  signedUrls: Array<{ key: string; expiresSeconds: number }> = [];

  async putObject(
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    contentType: string,
  ): Promise<PutResult> {
    this.putCalls++;
    const bytes = body instanceof Uint8Array
      ? body.slice()
      : new Uint8Array(await new Response(body).arrayBuffer());
    const etag = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
    this.objects.set(key, { bytes, contentType, etag });
    return { etag, sizeBytes: bytes.length };
  }

  async headObject(key: string): Promise<HeadResult> {
    const object = this.objects.get(key);
    return object ? { exists: true, sizeBytes: object.bytes.length } : { exists: false };
  }

  async deleteObject(key: string): Promise<void> {
    this.deleteCalls++;
    this.objects.delete(key);
  }

  async signGetUrl(key: string, expiresSeconds: number): Promise<string> {
    this.signedUrls.push({ key, expiresSeconds });
    return `memory://peach/${key}?expires=${expiresSeconds}`;
  }

  keys(): string[] {
    return [...this.objects.keys()];
  }

  keysWithPrefix(prefix: string): string[] {
    return this.keys().filter((key) => key.startsWith(prefix));
  }

  getBytes(key: string): Uint8Array | undefined {
    return this.objects.get(key)?.bytes;
  }
}
