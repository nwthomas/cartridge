import { json, requireAccount } from "../../../server/http";

/** The signed-in account: GET /api/me → { accountId, email } */
export async function GET() {
  const account = await requireAccount();
  if (account instanceof Response) return account;
  return json(account);
}
