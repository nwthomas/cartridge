import { MAX_SAVE_BYTES } from "../../../library/saves";
import { json, parseRomName, parseSize, readJson, storageError } from "../../../server/http";
import { findSave, presignSaveUpload } from "../../../server/s3";

/** The bucket's save for a ROM: GET /api/saves?name=Game.gba → { save: { etag, lastModified, url } | null } */
export async function GET(request: Request) {
  const name = parseRomName(new URL(request.url).searchParams.get("name"));
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  try {
    return json({ save: await findSave(name) });
  } catch (error) {
    return storageError(error);
  }
}

/** Starts a save upload: POST { name, size } → { uploadUrl } (a URL for exactly `size` bytes). */
export async function POST(request: Request) {
  const body = await readJson(request);
  const name = parseRomName(body.name);
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  const size = parseSize(body.size, MAX_SAVE_BYTES);
  if (!size) return json({ error: `Saves must be between 1 byte and ${MAX_SAVE_BYTES / 1024} KB` }, 400);
  try {
    return json({ uploadUrl: await presignSaveUpload(name, size) });
  } catch (error) {
    return storageError(error);
  }
}
