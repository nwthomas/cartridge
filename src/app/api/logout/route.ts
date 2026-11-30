import { cookies } from "next/headers";
import { deleteSession } from "../../../server/accounts";
import { json } from "../../../server/http";
import { SESSION_COOKIE } from "../../../server/session";

/** Signs out: ends the session in the database and clears its cookie. */
export async function POST() {
  const jar = await cookies();
  await deleteSession(jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  return json({ ok: true });
}
