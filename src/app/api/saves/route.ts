import { cleanRomName } from "../../../library/names";
import { findSave, presignSaveUpload } from "../../../server/s3";
import { json, storageError } from "../roms/respond";

function romName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = cleanRomName(raw);
  return name && name === raw ? name : null;
}

/** The bucket's save for a ROM: GET /api/saves?name=Game.gba → { save: { etag, lastModified, url } | null } */
export async function GET(request: Request) {
  const name = romName(new URL(request.url).searchParams.get("name"));
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  try {
    return json({ save: await findSave(name) });
  } catch (error) {
    return storageError(error);
  }
}

/** Starts a save upload: POST { name } → { uploadUrl } */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { name?: unknown };
  const name = romName(body.name);
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  try {
    return json({ uploadUrl: await presignSaveUpload(name) });
  } catch (error) {
    return storageError(error);
  }
}
