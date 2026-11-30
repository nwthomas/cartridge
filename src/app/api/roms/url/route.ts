import { json, nameParam, withAccount } from "../../../../server/http";
import { presignRomDownload } from "../../../../server/s3";

export const GET = withAccount(async ({ accountId }, request) => {
  const name = nameParam(request);
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  return json({ name, url: await presignRomDownload(accountId, name) });
});
