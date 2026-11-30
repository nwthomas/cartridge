import { GetBucketCorsCommand, PutBucketCorsCommand } from "@aws-sdk/client-s3";
import { createStorage, type Storage } from "../src/server/s3-client";

const origins = process.argv
  .slice(2)
  .flatMap((arg) => arg.split(/[\s,]+/))
  .filter(Boolean);
if (origins.length === 0) {
  console.error("usage: bun scripts/s3-cors.ts <origin> [origin...]  (e.g. https://cartridge.example.com)");
  process.exit(1);
}
for (const origin of origins) {
  if (!/^https?:\/\/[^/]+$/.test(origin)) {
    console.error(`s3-cors: "${origin}" isn't an origin (scheme://host[:port], no path)`);
    process.exit(1);
  }
}

let storage: Storage;
try {
  storage = createStorage();
} catch (error) {
  console.error(`s3-cors: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
const { client, bucket } = storage;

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
