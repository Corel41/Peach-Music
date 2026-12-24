// Cloudflare R2 (S3-compatible) ObjectStorage. Credentials are held by the S3
// client and are never logged or returned.

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import type { R2Config } from "../config.ts";
import type { HeadResult, ObjectStorage, PutResult } from "./object_storage.ts";

function clampExpiry(seconds: number): number {
  if (!Number.isFinite(seconds)) return 300;
  return Math.min(3600, Math.max(60, Math.floor(seconds)));
}

function isNotFound(error: unknown): boolean {
  const e = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  } | null;
  return (
    e?.name === "NotFound" ||
    e?.name === "NoSuchKey" ||
    e?.Code === "NotFound" ||
    e?.$metadata?.httpStatusCode === 404
  );
}

export class R2Storage implements ObjectStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: R2Config) {
    this.bucket = config.bucketName;
    this.client = new S3Client({
      region: "auto",
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async putObject(
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    contentType: string,
  ): Promise<PutResult> {
    // Read the body first so Content-Length is always known to the S3 API.
    const bytes = body instanceof Uint8Array
      ? body
      : new Uint8Array(await new Response(body).arrayBuffer());
    const response = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
        ContentLength: bytes.length,
      }),
    );
    return {
      etag: (response.ETag ?? "").replace(/"/g, ""),
      sizeBytes: bytes.length,
    };
  }

  async headObject(key: string): Promise<HeadResult> {
    try {
      const response = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return { exists: true, sizeBytes: response.ContentLength };
    } catch (error) {
      if (isNotFound(error)) return { exists: false };
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async signGetUrl(key: string, expiresSeconds: number): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ...(key.toLowerCase().endsWith(".mp3") ? { ResponseContentType: "audio/mpeg" } : {}),
    });
    return await getSignedUrl(this.client, command, { expiresIn: clampExpiry(expiresSeconds) });
  }
}
