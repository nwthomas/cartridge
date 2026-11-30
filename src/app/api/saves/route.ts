import { MAX_SAVE_BYTES } from "../../../library/saves";
import { json, nameParam, parseRomName, parseSize, readJson, withAccount } from "../../../server/http";
import { findSave, presignSaveUpload } from "../../../server/s3";

export const GET = withAccount(async ({ accountId }, request) => {
  const name = nameParam(request);
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  return json({ save: await findSave(accountId, name) });
});

export const POST = withAccount(async ({ accountId }, request) => {
  const body = await readJson(request);
  const name = parseRomName(body.name);
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  const size = parseSize(body.size, MAX_SAVE_BYTES);
  if (!size) return json({ error: `Saves must be between 1 byte and ${MAX_SAVE_BYTES / 1024} KB` }, 400);
  return json({ uploadUrl: await presignSaveUpload(accountId, name, size) });
});
