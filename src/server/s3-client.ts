import { S3Client } from "@aws-sdk/client-s3";

export class StorageNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`Storage isn't configured: set ${missing.join(", ")}`);
    this.name = "StorageNotConfiguredError";
  }
}

export interface Storage {
  client: S3Client;
  bucket: string;
}

export function createStorage(env: Record<string, string | undefined> = process.env): Storage {
  const value = (name: string) => env[name]?.trim() || undefined;
  const required = ["S3_ENDPOINT", "S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const missing = required.filter((name) => !value(name));
  if (missing.length > 0) throw new StorageNotConfiguredError(missing);

  const bucket = value("S3_BUCKET")!;
  return {
    bucket,
    client: new S3Client({
      endpoint: accountEndpoint(value("S3_ENDPOINT")!, bucket),
      region: value("S3_REGION"),
      credentials: { accessKeyId: value("S3_ACCESS_KEY_ID")!, secretAccessKey: value("S3_SECRET_ACCESS_KEY")! },
      forcePathStyle: value("S3_FORCE_PATH_STYLE")?.toLowerCase() !== "false",
      // Presigned URLs can't carry checksums computed in the browser.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
}

/** Strips a trailing /<bucket>: dashboards show the bucket URL, but the client adds the bucket itself. */
export function accountEndpoint(endpoint: string, bucket: string): string {
  const url = new URL(endpoint);
  const path = url.pathname.replace(/\/+$/, "");
  if (path === `/${bucket}`) url.pathname = "/";
  return url.toString().replace(/\/$/, "");
}
