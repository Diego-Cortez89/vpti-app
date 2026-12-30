import { createHash, createHmac } from "node:crypto";

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Konfigurasi ${name} belum diatur`);
  return value;
};

const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const hmac = (key: Buffer | string, value: string) =>
  createHmac("sha256", key).update(value).digest();

function signingKey(secret: string, date: string): Buffer {
  const kDate = hmac(`AWS4${secret}`, date);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  return hmac(kService, "aws4_request");
}

async function requestR2(method: "PUT" | "GET", key: string, body?: Buffer, contentType?: string): Promise<Buffer | null> {
  const account = required("R2_ACCOUNT_ID");
  const access = required("R2_ACCESS_KEY_ID");
  const secret = required("R2_SECRET_ACCESS_KEY");
  const bucket = required("R2_BUCKET_NAME");
  if (!/^[a-f0-9]{32}$/i.test(account)) throw new Error("R2_ACCOUNT_ID tidak valid");

  const host = `${account}.r2.cloudflarestorage.com`;
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  const url = `https://${host}/${encodeURIComponent(bucket)}/${encodedKey}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body ?? Buffer.alloc(0));
  const canonicalHeaderValues: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const requestHeaders: Record<string, string> = {
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (method === "PUT") {
    const type = contentType ?? "application/octet-stream";
    canonicalHeaderValues["content-type"] = type;
    requestHeaders["content-type"] = type;
  }
  const signedHeaders = Object.keys(canonicalHeaderValues).sort().join(";");
  const canonicalHeaders = Object.keys(canonicalHeaderValues).sort().map(k => `${k}:${canonicalHeaderValues[k].trim()}\n`).join("");
  const canonicalRequest = [method, new URL(url).pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", signingKey(secret, date)).update(stringToSign).digest("hex");
  requestHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${access}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: method === "PUT" ? body : undefined,
  });
  if (method === "GET" && response.status === 404) return null;
  if (!response.ok) {
    // Do not expose credentials or signed request headers in logs/errors.
    throw new Error(`Cloudflare R2 request gagal (HTTP ${response.status})`);
  }
  return method === "GET" ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0);
}

export async function putR2Object(key: string, body: Buffer, contentType: string): Promise<void> {
  await requestR2("PUT", key, body, contentType);
}

export async function getR2Object(key: string): Promise<Buffer | null> {
  return requestR2("GET", key);
}
