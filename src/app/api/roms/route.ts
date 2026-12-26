import { cleanRomName, MAX_ROM_BYTES } from "../../../library/names";
import { json, nameParam, parseSize, readJson, withAccount } from "../../../server/http";
import { deleteRom, listRoms, presignRomUpload } from "../../../server/s3";

export const GET = withAccount(async ({ accountId }, request) =>
  json({ roms: await listRoms(accountId, new URL(request.url).searchParams.get("fresh") === "1") }),
);

export const POST = withAccount(async ({ accountId }, request) => {
  const body = await readJson(request);
  const name = typeof body.name === "string" ? cleanRomName(body.name) : null;
  if (!name) return json({ error: "Only .gb, .gbc and .gba files can be uploaded" }, 400);
  const size = parseSize(body.size, MAX_ROM_BYTES);
  if (!size) return json({ error: `ROMs must be between 1 byte and ${MAX_ROM_BYTES / 1024 / 1024} MB` }, 400);
  return json({ name, uploadUrl: await presignRomUpload(accountId, name, size) });
});

export const DELETE = withAccount(async ({ accountId }, request) => {
  const name = nameParam(request);
  if (!name) return json({ error: "Unknown ROM name" }, 400);
  await deleteRom(accountId, name);
  return json({ deleted: name });
});
