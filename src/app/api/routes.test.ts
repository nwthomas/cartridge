// Covers the API route handlers and the login server action in one file.
//
// They share a file on purpose: Bun's mock.module registry is process-global,
// and both suites mock the same server modules (accounts, s3, next/headers).
// Registering those mocks from two separate test files makes whichever file
// loads first win, leaving the other linked against an incomplete mock. One
// file means one registry, so `bun test ./src` stays green.
import { beforeEach, describe, expect, mock, test } from "bun:test";

process.env.ALLOWED_EMAILS = "player@example.com, other@example.com";

// --- mock state -----------------------------------------------------------
let cookieValue: string | undefined = "session-token";
let sessionResult: { accountId: string; email: string } | null | Error = {
  accountId: "acc-1",
  email: "player@example.com",
};
const setCookies: Array<[string, string, Record<string, unknown>]> = [];
const deletedCookies: string[] = [];
const deletedSessions: Array<string | undefined> = [];

let listRomsResult: unknown = [{ name: "game.gba", size: 1024, uploadedAt: null }];
let findSaveResult: unknown = { etag: "etag-1", lastModified: 1, url: "https://s3/save" };
let storageThrows: Error | null = null;

let redirectPath: string | null = null;
const afterTasks: Array<() => Promise<void>> = [];
const sentEmails: Array<[string, string]> = [];
const seededAccounts: string[] = [];

let createCodeResult: string = "123456";
let createCodeThrows = false;
let redeemResult: { token: string; accountId: string; created: boolean } | null = null;
let redeemThrows = false;
let consumeWaitMs = 0;
let consumeThrows = false;

// --- mocks ----------------------------------------------------------------
mock.module("server-only", () => ({}));
mock.module("next/navigation", () => ({
  redirect: (path: string) => {
    redirectPath = path;
    throw new Error("__redirect__");
  },
}));
// The routes build responses with the real NextResponse; only `after` needs a
// test double, so keep the real exports and override just that one.
const realNextServer = await import("next/server");
mock.module("next/server", () => ({
  ...realNextServer,
  after: (task: () => Promise<void>) => {
    afterTasks.push(task);
  },
}));
mock.module("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7, 70.41.3.18" }),
  cookies: async () => ({
    get: (name: string) => (cookieValue ? { name, value: cookieValue } : undefined),
    set: (name: string, value: string, opts: Record<string, unknown>) => {
      setCookies.push([name, value, opts]);
    },
    delete: (name: string) => {
      deletedCookies.push(name);
    },
  }),
}));
mock.module("../../server/accounts", () => ({
  findSession: async (token: string | undefined) => {
    if (sessionResult instanceof Error) throw sessionResult;
    return token ? sessionResult : null;
  },
  deleteSession: async (token: string | undefined) => {
    deletedSessions.push(token);
  },
  createLoginCode: async () => {
    if (createCodeThrows) throw new Error("db down");
    return createCodeResult;
  },
  redeemLoginCode: async () => {
    if (redeemThrows) throw new Error("db down");
    return redeemResult;
  },
}));
mock.module("../../server/email", () => ({
  sendLoginCode: async (email: string, code: string) => {
    sentEmails.push([email, code]);
  },
}));
mock.module("../../server/rate-limit", () => ({
  consumeLimit: async () => {
    if (consumeThrows) throw new Error("db down");
    return consumeWaitMs;
  },
  clearLimit: async () => {},
  GUESS_LIMIT: { bucket: "guess", max: 10, windowS: 600 },
  SEND_LIMIT: { bucket: "send", max: 10, windowS: 600 },
}));
mock.module("../../server/s3", () => ({
  listRoms: async () => {
    if (storageThrows) throw storageThrows;
    return listRomsResult;
  },
  presignRomUpload: async () => "https://s3/upload",
  presignRomDownload: async () => "https://s3/download",
  deleteRom: async () => {},
  findSave: async () => {
    if (storageThrows) throw storageThrows;
    return findSaveResult;
  },
  presignSaveUpload: async () => "https://s3/save-upload",
  seedDefaultLibrary: async (accountId: string) => {
    seededAccounts.push(accountId);
    return 1;
  },
}));

// --- imports under test -------------------------------------------------------
const { GET: meGET } = await import("./me/route");
const { GET: romsGET, POST: romsPOST, DELETE: romsDELETE } = await import("./roms/route");
const { GET: savesGET, POST: savesPOST } = await import("./saves/route");
const { GET: romUrlGET } = await import("./roms/url/route");
const { POST: logoutPOST } = await import("./logout/route");
const { StorageNotConfiguredError } = await import("../../server/s3-client");
const { SESSION_COOKIE, SESSION_MAX_AGE_S } = await import("../../server/session");
const { login } = await import("../login/actions");

const req = (url: string, init?: RequestInit) => new Request(`http://cartridge.test${url}`, init);
const jsonRequest = (url: string, body: unknown) =>
  req(url, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.append(key, value);
  return fd;
};
const emailState = { step: "email", email: "", error: null } as const;
const runAfter = async () => {
  const tasks = afterTasks.splice(0, afterTasks.length);
  for (const task of tasks) await task();
};
// redirect() throws in real Next; the action stops there, so callers see a throw.
const expectRedirect = async (promise: Promise<unknown>) => {
  let caught: unknown = null;
  await promise.catch((error) => {
    caught = error;
  });
  expect(caught).toBeInstanceOf(Error);
  expect((caught as Error).message).toBe("__redirect__");
};

beforeEach(() => {
  cookieValue = "session-token";
  sessionResult = { accountId: "acc-1", email: "player@example.com" };
  setCookies.length = 0;
  deletedCookies.length = 0;
  deletedSessions.length = 0;
  listRomsResult = [{ name: "game.gba", size: 1024, uploadedAt: null }];
  findSaveResult = { etag: "etag-1", lastModified: 1, url: "https://s3/save" };
  storageThrows = null;
  redirectPath = null;
  afterTasks.length = 0;
  sentEmails.length = 0;
  seededAccounts.length = 0;
  createCodeResult = "123456";
  createCodeThrows = false;
  redeemResult = null;
  redeemThrows = false;
  consumeWaitMs = 0;
  consumeThrows = false;
});

// --- API route tests ---------------------------------------------------------
describe("session gating", () => {
  test("every route returns 401 when there is no session cookie", async () => {
    cookieValue = undefined;
    const responses = await Promise.all([
      meGET(req("/api/me")),
      romsGET(req("/api/roms")),
      romsPOST(jsonRequest("/api/roms", { name: "game.gba", size: 10 })),
      romsDELETE(req("/api/roms?name=game.gba", { method: "DELETE" })),
      savesGET(req("/api/saves?name=game.gba")),
      savesPOST(jsonRequest("/api/saves", { name: "game.gba", size: 10 })),
      romUrlGET(req("/api/roms/url?name=game.gba")),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Not signed in" });
    }
  });

  test("a failing session lookup fails closed with 503", async () => {
    sessionResult = new Error("database down");
    const response = await meGET(req("/api/me"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Sign-in is unavailable" });
  });
});

describe("GET /api/me", () => {
  test("returns the signed-in account", async () => {
    const response = await meGET(req("/api/me"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accountId: "acc-1", email: "player@example.com" });
  });
});

describe("/api/roms", () => {
  test("GET lists the account's ROMs", async () => {
    const response = await romsGET(req("/api/roms"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ roms: [{ name: "game.gba", size: 1024, uploadedAt: null }] });
  });

  test("POST rejects a non-ROM name", async () => {
    const response = await romsPOST(jsonRequest("/api/roms", { name: "not-a-rom", size: 10 }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Only .gb, .gbc and .gba files can be uploaded" });
  });

  test("POST rejects a missing or out-of-range size", async () => {
    for (const size of [0, -5, 1.5, "10", 999 * 1024 * 1024]) {
      const response = await romsPOST(jsonRequest("/api/roms", { name: "game.gba", size }));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain("between 1 byte");
    }
  });

  test("POST returns a presigned upload URL for a valid ROM", async () => {
    const response = await romsPOST(jsonRequest("/api/roms", { name: "Game.GBA", size: 1024 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "Game.gba", uploadUrl: "https://s3/upload" });
  });

  test("DELETE requires a name", async () => {
    const response = await romsDELETE(req("/api/roms", { method: "DELETE" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Unknown ROM name" });
  });

  test("DELETE removes a named ROM", async () => {
    const response = await romsDELETE(req("/api/roms?name=game.gba", { method: "DELETE" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: "game.gba" });
  });
});

describe("/api/roms/url", () => {
  test("GET requires a name", async () => {
    const response = await romUrlGET(req("/api/roms/url"));
    expect(response.status).toBe(400);
  });

  test("GET returns a presigned download URL", async () => {
    const response = await romUrlGET(req("/api/roms/url?name=game.gba"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "game.gba", url: "https://s3/download" });
  });
});

describe("/api/saves", () => {
  test("GET requires a name", async () => {
    const response = await savesGET(req("/api/saves"));
    expect(response.status).toBe(400);
  });

  test("GET returns the save when one exists", async () => {
    const response = await savesGET(req("/api/saves?name=game.gba"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ save: { etag: "etag-1", lastModified: 1, url: "https://s3/save" } });
  });

  test("POST rejects an unknown ROM name", async () => {
    const response = await savesPOST(jsonRequest("/api/saves", { name: "../evil.gba", size: 10 }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Unknown ROM name" });
  });

  test("POST rejects an out-of-range size", async () => {
    const response = await savesPOST(jsonRequest("/api/saves", { name: "game.gba", size: 0 }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("between 1 byte");
  });

  test("POST returns a presigned save-upload URL", async () => {
    const response = await savesPOST(jsonRequest("/api/saves", { name: "game.gba", size: 512 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ uploadUrl: "https://s3/save-upload" });
  });
});

describe("storage failures", () => {
  test("unconfigured storage surfaces as 503", async () => {
    storageThrows = new StorageNotConfiguredError(["S3_BUCKET"]);
    const response = await romsGET(req("/api/roms"));
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("isn't configured");
  });

  test("any other storage failure surfaces as 502", async () => {
    storageThrows = new Error("network blip");
    const response = await romsGET(req("/api/roms"));
    expect(response.status).toBe(502);
    expect((await response.json()).error).toContain("Storage request failed");
  });
});

describe("POST /api/logout", () => {
  test("deletes the session and clears the cookie", async () => {
    const response = await logoutPOST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(deletedSessions).toEqual(["session-token"]);
    expect(deletedCookies).toEqual([SESSION_COOKIE]);
  });
});

// --- login action tests --------------------------------------------------------
describe("login: request email step", () => {
  test("rejects an invalid email without touching the database", async () => {
    const state = await login(emailState, form({ email: "not-an-email" }));
    expect(state).toEqual({ step: "email", email: "not-an-email", error: "Enter a valid email address." });
    expect(afterTasks).toHaveLength(0);
  });

  test("sends a code to an allowed email and moves to the code step", async () => {
    const state = await login(emailState, form({ email: " Player@Example.com " }));
    expect(state).toEqual({ step: "code", email: "player@example.com", error: null });
    expect(afterTasks).toHaveLength(1);
    await runAfter();
    expect(sentEmails).toEqual([["player@example.com", "123456"]]);
  });

  test("gives the same answer for a disallowed email but sends nothing", async () => {
    process.env.ALLOWED_EMAILS = "other@example.com";
    const state = await login(emailState, form({ email: "player@example.com" }));
    expect(state).toEqual({ step: "code", email: "player@example.com", error: null });
    expect(afterTasks).toHaveLength(0);
    await runAfter();
    expect(sentEmails).toHaveLength(0);
    process.env.ALLOWED_EMAILS = "player@example.com, other@example.com";
  });

  test("stays quiet when code creation is rate-limited", async () => {
    createCodeResult = "rate-limited";
    await login(emailState, form({ email: "player@example.com" }));
    await runAfter();
    expect(sentEmails).toHaveLength(0);
  });

  test("stays quiet when code creation fails", async () => {
    createCodeThrows = true;
    const state = await login(emailState, form({ email: "player@example.com" }));
    expect(state.error).toBeNull();
    await runAfter();
    expect(sentEmails).toHaveLength(0);
  });

  test("reports a send rate limit with a minute count", async () => {
    consumeWaitMs = 120_000;
    const state = await login(emailState, form({ email: "player@example.com" }));
    expect(state).toEqual({ step: "email", email: "player@example.com", error: "Too many requests. Wait 2 min." });
  });

  test("reports an unavailable rate limiter as unavailable sign-in", async () => {
    consumeThrows = true;
    const state = await login(emailState, form({ email: "player@example.com" }));
    expect(state).toEqual({
      step: "email",
      email: "player@example.com",
      error: "Sign-in is unavailable. Try again in a moment.",
    });
  });
});

describe("login: verify code step", () => {
  test("rejects a missing code", async () => {
    const state = await login(
      { step: "code", email: "player@example.com", error: null },
      form({ intent: "verify", email: "player@example.com" }),
    );
    expect(state).toEqual({
      step: "code",
      email: "player@example.com",
      error: "Enter the 6-digit code from the email.",
    });
  });

  test("reports a guess rate limit with a minute count", async () => {
    consumeWaitMs = 90_000;
    const state = await login(
      { step: "code", email: "player@example.com", error: null },
      form({ intent: "verify", email: "player@example.com", code: "123456" }),
    );
    expect(state.error).toBe("Too many tries. Wait 2 min.");
  });

  test("rejects a wrong code", async () => {
    redeemResult = null;
    const state = await login(
      { step: "code", email: "player@example.com", error: null },
      form({ intent: "verify", email: "player@example.com", code: "000000" }),
    );
    expect(state.error).toBe("That code didn't work. Check the email and try again.");
    expect(setCookies).toHaveLength(0);
  });

  test("reports an unavailable code check as unavailable sign-in", async () => {
    redeemThrows = true;
    const state = await login(
      { step: "code", email: "player@example.com", error: null },
      form({ intent: "verify", email: "player@example.com", code: "123456" }),
    );
    expect(state.error).toBe("Sign-in is unavailable. Try again in a moment.");
  });

  test("signs in a new account, seeds its library, and redirects", async () => {
    redeemResult = { token: "tok", accountId: "acc-9", created: true };
    await expectRedirect(
      login(
        { step: "code", email: "player@example.com", error: null },
        form({ intent: "verify", email: "player@example.com", code: "123456" }),
      ),
    );
    expect(setCookies).toHaveLength(1);
    const [name, value, opts] = setCookies[0];
    expect(name).toBe(SESSION_COOKIE);
    expect(value).toBe("tok");
    expect(opts).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_S });
    expect(seededAccounts).toEqual(["acc-9"]);
    expect(redirectPath).toBe("/");
  });

  test("signs in a returning account without seeding", async () => {
    redeemResult = { token: "tok", accountId: "acc-1", created: false };
    await expectRedirect(
      login(
        { step: "code", email: "player@example.com", error: null },
        form({ intent: "verify", email: "player@example.com", code: "123456" }),
      ),
    );
    expect(seededAccounts).toHaveLength(0);
    expect(redirectPath).toBe("/");
  });

  test("honours a safe next path", async () => {
    redeemResult = { token: "tok", accountId: "acc-1", created: false };
    await expectRedirect(
      login(
        { step: "code", email: "player@example.com", error: null },
        form({ intent: "verify", email: "player@example.com", code: "123456", next: "/play?game=a.gba" }),
      ),
    );
    expect(redirectPath).toBe("/play?game=a.gba");
  });

  test("rejects an unsafe next path and falls back home", async () => {
    redeemResult = { token: "tok", accountId: "acc-1", created: false };
    await expectRedirect(
      login(
        { step: "code", email: "player@example.com", error: null },
        form({ intent: "verify", email: "player@example.com", code: "123456", next: "//evil.com" }),
      ),
    );
    expect(redirectPath).toBe("/");
  });
});

describe("login: back intent", () => {
  test("returns to the email step with the previous email", async () => {
    const state = await login({ step: "code", email: "player@example.com", error: "x" }, form({ intent: "back" }));
    expect(state).toEqual({ step: "email", email: "player@example.com", error: null });
  });
});
