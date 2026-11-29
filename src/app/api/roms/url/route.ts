import { cleanRomName } from "../../../../library/names";
import { presignDownload } from "../../../../server/s3";
import { json, storageError } from "../respond";

/** A presigned download URL for one ROM: GET /api/roms/url?name=Game.gba */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("name") ?? "";
  const name = cleanRomName(raw);
  if (!name || name !== raw) return json({ error: "Unknown ROM name" }, 400);
  try {
    return json({ name, url: await presignDownload(name) });
  } catch (error) {
    return storageError(error);
  }
}
