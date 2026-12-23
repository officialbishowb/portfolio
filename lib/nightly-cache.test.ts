import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { lastRun, nextRun, readCache, startNightlyRefresh, writeCache } from "./nightly-cache"

interface Payload { username: string }
const payload = (username: string): Payload => ({ username })
const read = (from = dir) => readCache<Payload>("books", from)
let dir = ""
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), "nightly-")) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

describe("schedule (03:00 Europe/Vienna)", () => {
  const next = (iso: string) => nextRun(new Date(iso)).toISOString()
  test("winter is 02:00 UTC", () => expect(next("2026-11-29T12:00:00Z")).toBe("2026-11-30T02:00:00.000Z"))
  test("summer is 01:00 UTC", () => expect(next("2026-07-01T12:00:00Z")).toBe("2026-07-02T01:00:00.000Z"))
  test("spring forward night", () => expect(next("2026-03-28T12:00:00Z")).toBe("2026-03-29T01:00:00.000Z"))
  test("fall back night", () => expect(next("2026-10-24T12:00:00Z")).toBe("2026-10-25T02:00:00.000Z"))
  test("exactly at the run time moves to the next day", () =>
    expect(next("2026-11-29T02:00:00Z")).toBe("2026-11-30T02:00:00.000Z"))
  test("lastRun returns the most recent 03:00", () =>
    expect(lastRun(new Date("2026-11-29T01:00:00Z")).toISOString()).toBe("2026-11-28T02:00:00.000Z"))
})

describe("cache file", () => {
  test("missing or corrupt file reads as null", async () => {
    expect(await read()).toBeNull()
    await writeFile(path.join(dir, "books.json"), "{oops")
    expect(await read()).toBeNull()
  })
  test("the pre-rename format without `data` reads as null", async () => {
    await writeFile(path.join(dir, "books.json"), JSON.stringify({ fetchedAt: "2026-11-29T02:00:00.000Z", library: {} }))
    expect(await read()).toBeNull()
  })
  test("each name has its own file", async () => {
    await writeCache("projects", dir, { fetchedAt: "2026-11-29T02:00:00.000Z", data: ["p"] })
    expect(await read()).toBeNull()
    expect((await readCache<string[]>("projects", dir))?.data).toEqual(["p"])
  })
  test("round-trips and creates the directory", async () => {
    const nested = path.join(dir, "a", "b")
    await writeCache("books", nested, { fetchedAt: "2026-11-29T02:00:00.000Z", data: payload("u") })
    expect((await read(nested))?.data.username).toBe("u")
  })
})

describe("nightly refresh", () => {
  // Fake clock: timers are collected and run by hand, which moves time forward.
  function harness(results: (Payload | Error)[], start = "2026-11-29T12:00:00Z") {
    let now = new Date(start).getTime()
    let pending: { fn: () => unknown; ms: number } | undefined
    let calls = 0
    const options = {
      name: "books",
      dir,
      now: () => new Date(now),
      load: async () => {
        const result = results[Math.min(calls++, results.length - 1)]
        if (result instanceof Error) throw result
        return result
      },
      setTimer: (fn: () => unknown, ms: number) => { pending = { fn, ms } },
      log: () => {},
    }
    return {
      options,
      calls: () => calls,
      delay: () => pending!.ms,
      async tick(early = 0) {
        const { fn, ms } = pending!
        now += ms - early
        await fn()
      },
    }
  }
  const HOUR = 3_600_000

  test("fetches on start when there is no cache, then waits for 03:00", async () => {
    const h = harness([payload("new")])
    await startNightlyRefresh(h.options)
    expect(h.calls()).toBe(1)
    expect((await read())?.data.username).toBe("new")
    expect(h.delay()).toBe(14 * HOUR)
  })

  test("does not fetch on start when the cache is newer than the last 03:00", async () => {
    await writeCache("books", dir, { fetchedAt: "2026-11-29T02:00:05.000Z", data: payload("old") })
    const h = harness([payload("new")])
    await startNightlyRefresh(h.options)
    expect(h.calls()).toBe(0)
  })

  test("keeps old data and stops after 3 attempts per night", async () => {
    await writeCache("books", dir, { fetchedAt: "2026-11-01T00:00:00.000Z", data: payload("old") })
    const h = harness([new Error("down")])
    await startNightlyRefresh(h.options)
    expect(h.delay()).toBe(HOUR)
    await h.tick()
    expect(h.delay()).toBe(HOUR)
    await h.tick()
    expect(h.calls()).toBe(3)
    expect(h.delay()).toBe(12 * HOUR) // 14:00Z -> 02:00Z
    expect((await read())?.data.username).toBe("old")
  })

  test("does not retry an invalid token", async () => {
    const h = harness([Object.assign(new Error("invalid_token"), { status: 401 })])
    await startNightlyRefresh(h.options)
    expect(h.delay()).toBe(14 * HOUR)
  })

  test("a timer firing slightly early does not run twice that night", async () => {
    const h = harness([payload("new")])
    await startNightlyRefresh(h.options)
    await h.tick(5)
    expect(h.calls()).toBe(2)
    expect(h.delay()).toBeGreaterThan(23 * HOUR)
  })
})
