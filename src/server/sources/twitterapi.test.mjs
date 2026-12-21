import { expect, mock, test } from "bun:test";

mock.module("../../lib/env", () => ({
  env: { TWITTER_ENABLED: true, TWITTERAPI_IO_API_KEY: "offline" },
}));
mock.module("./twitter-config", () => ({
  twitterConfig: { accounts: ["a", "b"], keywords: ["x", "y"] },
}));
const request = mock();
mock.module("../utils/rate-limiter", () => ({ rateLimitedFetch: request }));

const { twitterSource } = await import("./twitterapi");
const shutdown = () => Response.json({ code: "service_discontinued" }, { status: 410 });

test("a shutdown during account ingestion stops all remaining searches", async () => {
  request.mockClear();
  request.mockImplementation(shutdown);
  await expect(twitterSource.fetchItems(null)).rejects.toThrow(/discontinued/);
  expect(request).toHaveBeenCalledTimes(1);
});

test("an unrelated 410 stays local, but a discontinued keyword search fails the run", async () => {
  request.mockClear();
  request.mockImplementationOnce(() => Response.json({ code: "gone" }, { status: 410 }));
  request.mockImplementationOnce(() => Response.json({ tweets: [] }));
  request.mockImplementation(shutdown);
  await expect(twitterSource.fetchItems(null)).rejects.toThrow(/discontinued/);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[2][0]).toContain("/twitter/search?");
});

test("items collected before a shutdown are retained", async () => {
  request.mockClear();
  request.mockImplementationOnce(() => Response.json({
    tweets: [{ id: "1", text: "Earlier result", created_at: "2026-12-17" }],
  }));
  request.mockImplementation(shutdown);
  const { items } = await twitterSource.fetchItems(null);
  expect(items.map(item => item.externalId)).toEqual(["1"]);
  expect(request).toHaveBeenCalledTimes(2);
});
