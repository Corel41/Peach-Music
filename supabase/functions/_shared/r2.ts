// AWS Signature V4 query signing for Cloudflare R2 (S3-compatible) GET URLs.
// Hand-rolled so the Edge Functions need no AWS SDK at cold start.

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: () => Date;
}

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(data));
  return toHex(digest);
}

async function hmac(key: ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

function encodeKeyPath(key: string): string {
  return key.split("/").map(encodeRfc3986).join("/");
}

function validateKey(key: string): void {
  if (!key || key.startsWith("/") || key.includes("\\") || key.includes("?") || key.includes("#")) {
    throw new Error("invalid storage key");
  }
  for (const segment of key.split("/")) {
    if (segment === "" || segment === "." || segment === "..") {
      throw new Error("invalid storage key");
    }
  }
}

function clampExpiry(expiresSeconds: number): number {
  if (!Number.isFinite(expiresSeconds)) return 300;
  return Math.min(3600, Math.max(60, Math.floor(expiresSeconds)));
}

export function createR2Signer(config: R2Config) {
  const endpoint = new URL(config.endpoint);
  const basePath = endpoint.pathname.replace(/\/+$/, "");

  async function signGetUrl(key: string, expiresSeconds: number, contentType?: string): Promise<string> {
    validateKey(key);
    const expires = clampExpiry(expiresSeconds);
    const now = config.now ? config.now() : new Date();
    const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const canonicalUri = `${basePath}/${encodeRfc3986(config.bucket)}/${encodeKeyPath(key)}`;
    const params: Record<string, string> = {
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": `${config.accessKeyId}/${credentialScope}`,
      "X-Amz-Date": amzDate,
      "X-Amz-Expires": String(expires),
      "X-Amz-SignedHeaders": "host",
    };
    if (contentType) {
      params["response-content-type"] = contentType;
    }
    const canonicalQuery = Object.keys(params)
      .sort()
      .map((name) => `${encodeRfc3986(name)}=${encodeRfc3986(params[name])}`)
      .join("&");

    const host = endpoint.host;
    const canonicalHeaders = `host:${host}\n`;
    const signedHeaders = "host";
    const canonicalRequest = [
      "GET",
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join("\n");

    const rawSecret = encoder.encode(`AWS4${config.secretAccessKey}`);
    const secretBuffer = rawSecret.buffer.slice(rawSecret.byteOffset, rawSecret.byteOffset + rawSecret.byteLength) as ArrayBuffer;
    const kDate = await hmac(secretBuffer, dateStamp);
    const kRegion = await hmac(kDate, region);
    const kService = await hmac(kRegion, service);
    const kSigning = await hmac(kService, "aws4_request");
    const signature = toHex(await hmac(kSigning, stringToSign));

    return `${endpoint.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  return { signGetUrl };
}

// Signs with the R2_* Edge Function secrets. R2_PUBLIC_BASE_URL is never used.
export async function signGetUrl(key: string, expiresSeconds: number, contentType?: string): Promise<string> {
  const endpoint = Deno.env.get("R2_ENDPOINT");
  const bucket = Deno.env.get("R2_BUCKET_NAME");
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("R2 storage is not configured");
  }
  const signer = createR2Signer({ endpoint, bucket, accessKeyId, secretAccessKey });
  return await signer.signGetUrl(key, expiresSeconds, contentType);
}
