// Lets the browser upload and download ROMs straight to/from the bucket (the app hands it
// presigned URLs). Run once per bucket, listing every origin the app is served from:
//
//   bun scripts/s3-cors.ts https://gamekid.example.com http://localhost:3000
//   make s3-cors ORIGINS="https://gamekid.example.com http://localhost:3000"
//
// Reads the S3_* variables from .env / the environment (bun loads .env automatically).
import { GetBucketCorsCommand, PutBucketCorsCommand, S3Client } from "@aws-sdk/client-s3";

const origins = process.argv
  .slice(2)
  .flatMap((arg) => arg.split(/[\s,]+/))
  .filter(Boolean);
if (origins.length === 0) {
  console.error("usage: bun scripts/s3-cors.ts <origin> [origin...]  (e.g. https://gamekid.example.com)");
  process.exit(1);
}
for (const origin of origins) {
  if (!/^https?:\/\/[^/]+$/.test(origin)) {
    console.error(`s3-cors: "${origin}" isn't an origin (scheme://host[:port], no path)`);
    process.exit(1);
  }
}

const env = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`s3-cors: ${name} is not set`);
    process.exit(1);
  }
  return value;
};

const bucket = env("S3_BUCKET");
const client = new S3Client({
  endpoint: env("S3_ENDPOINT"),
  region: env("S3_REGION"),
  credentials: { accessKeyId: env("S3_ACCESS_KEY_ID"), secretAccessKey: env("S3_SECRET_ACCESS_KEY") },
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE?.trim().toLowerCase() !== "false",
});

try {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: origins,
            AllowedMethods: ["GET", "HEAD", "PUT"],
            AllowedHeaders: ["content-type"],
            ExposeHeaders: ["ETag", "Content-Length"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
} catch (error) {
  if (error instanceof Error && error.name === "NotImplemented") {
    console.error(
      `s3-cors: this provider doesn't support setting CORS through the API (MinIO, for example, allows every origin by default). Configure CORS for ${origins.join(", ")} in its console instead.`,
    );
    process.exit(1);
  }
  throw error;
}
const current = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
console.log(`s3-cors: ${bucket} now allows`, JSON.stringify(current.CORSRules, null, 2));
