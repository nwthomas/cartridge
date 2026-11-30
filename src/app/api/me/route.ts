import { json, withAccount } from "../../../server/http";

export const GET = withAccount(async (account) => json(account));
