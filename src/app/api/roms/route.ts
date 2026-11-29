import { cleanRomName, MAX_ROM_BYTES } from "../../../library/names";
import { deleteRom, listRoms, presignUpload } from "../../../server/s3";
import { json, storageError } from "./respond";

/** The ROMs in the bucket. */
export async function GET() {
  try {
    return json({ roms: await listRoms() });
  } catch (error) {
    return storageError(error);
  }
}

/** Starts an upload: validates the name and size, returns a presigned PUT URL. */
export async function POST(request: Request) {
  let body: { name?: unknown; size?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Expected a JSON body" }, 400);
  }
  const name = typeof body.name === "string" ? cleanRomName(body.name) : null;
  if (!name) return json({ error: "Only .gb, .gbc and .gba files can be uploaded" }, 400);
  const size = typeof body.size === "number" ? body.size : NaN;
  if (!Number.isInteger(size) || size <= 0 || size > MAX_ROM_BYTES) {
    return json({ error: `ROMs must be between 1 byte and ${MAX_ROM_BYTES / 1024 / 1024} MB` }, 400);
  }
  try {
    return json({ name, uploadUrl: await presignUpload(name) });
  } catch (error) {
    return storageError(error);
  }
}

/** Deletes a ROM from the bucket: DELETE /api/roms?name=Game.gba */
export async function DELETE(request: Request) {
  const raw = new URL(request.url).searchParams.get("name") ?? "";
  const name = cleanRomName(raw);
  if (!name || name !== raw) return json({ error: "Unknown ROM name" }, 400);
  try {
    await deleteRom(name);
    return json({ deleted: name });
  } catch (error) {
    return storageError(error);
  }
}
