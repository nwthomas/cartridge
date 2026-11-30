import { cleanRomName, MAX_ROM_BYTES } from "../../../library/names";
import { json, parseRomName, parseSize, readJson, requireAccount, storageError } from "../../../server/http";
import { deleteRom, listRoms, presignRomUpload } from "../../../server/s3";

/** The ROMs in the bucket. */
export async function GET() {
  const account = await requireAccount();
  if (account instanceof Response) return account;
  try {
    return json({ roms: await listRoms(account.accountId) });
  } catch (error) {
    return storageError(error);
  }
}

/** Starts an upload: POST { name, size } → { name, uploadUrl } (a URL for exactly `size` bytes). */
export async function POST(request: Request) {
  const account = await requireAccount();
  if (account instanceof Response) return account;
  const body = await readJson(request);
  const name = typeof body.name === "string" ? cleanRomName(body.name) : null;
  if (!name) return json({ error: "Only .gb, .gbc and .gba files can be uploaded" }, 400);
  const size = parseSize(body.size, MAX_ROM_BYTES);
  if (!size) return json({ error: `ROMs must be between 1 byte and ${MAX_ROM_BYTES / 1024 / 1024} MB` }, 400);
  try {
    return json({ name, uploadUrl: await presignRomUpload(account.accountId, name, size) });
  } catch (error) {
    return storageError(error);
  }
}

/** Deletes a ROM from the bucket: DELETE /api/roms?name=Game.gba */
export async function DELETE(request: Request) {
  const account = await requireAccount();
  if (account instanceof Response) return account;
  const name = parseRomName(new URL(request.url).searchParams.get("name"));
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  try {
    await deleteRom(account.accountId, name);
    return json({ deleted: name });
  } catch (error) {
    return storageError(error);
  }
}
