import { json, parseRomName, storageError } from "../../../../server/http";
import { presignRomDownload } from "../../../../server/s3";

/** A download URL for one ROM: GET /api/roms/url?name=Game.gba */
export async function GET(request: Request) {
  const name = parseRomName(new URL(request.url).searchParams.get("name"));
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  try {
    return json({ name, url: await presignRomDownload(name) });
  } catch (error) {
    return storageError(error);
  }
}
