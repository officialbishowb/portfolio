import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { HardcoverError, type Library } from "./hardcover"

const RUN_HOUR = 3
const TIME_ZONE = "Europe/Vienna"
const RETRY_MS = 60 * 60 * 1000
const MAX_ATTEMPTS = 3

export interface CachedLibrary {
  fetchedAt: string
  library: Library
}

export const dataDir = () => process.env.DATA_DIR ?? path.join(process.cwd(), "data")

export async function readCache(dir = dataDir()): Promise<CachedLibrary | null> {
  try {
    return JSON.parse(await readFile(path.join(dir, "books.json"), "utf8"))
  } catch {
    return null
  }
}

export async function writeCache(dir: string, data: CachedLibrary): Promise<void> {
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, "books.json")
  // Write then rename, so the page never reads a half-written file.
  await writeFile(`${file}.tmp`, JSON.stringify(data))
  await rename(`${file}.tmp`, file)
}

const viennaHour = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", hourCycle: "h23" })

/** 03:00 Vienna on the UTC calendar day of `day`, shifted by `offsetDays`. */
function runOn(day: Date, offsetDays: number): Date {
  const utc = (hour: number) =>
    new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + offsetDays, hour))
  // Vienna is UTC+1 or UTC+2.
  const summer = utc(RUN_HOUR - 2)
  return Number(viennaHour.format(summer)) === RUN_HOUR ? summer : utc(RUN_HOUR - 1)
}

export const nextRun = (now: Date): Date => [0, 1, 2].map((d) => runOn(now, d)).find((run) => run > now)!

export const lastRun = (now: Date): Date => [0, -1, -2].map((d) => runOn(now, d)).find((run) => run <= now)!

interface RefreshOptions {
  load: () => Promise<Library>
  dir?: string
  now?: () => Date
  setTimer?: (fn: () => unknown, ms: number) => void
  log?: (message: string) => void
}

export async function startNightlyRefresh({
  load,
  dir = dataDir(),
  now = () => new Date(),
  setTimer = (fn, ms) => void setTimeout(fn, ms).unref(),
  log = console.log,
}: RefreshOptions): Promise<void> {
  const scheduleNight = (after: Date) => {
    const target = nextRun(after)
    // `target` guards against a timer that fires a few ms early.
    setTimer(
      () => attempt(1, new Date(Math.max(now().getTime(), target.getTime()))),
      target.getTime() - now().getTime(),
    )
  }

  const attempt = async (count: number, night: Date): Promise<void> => {
    try {
      const library = await load()
      await writeCache(dir, { fetchedAt: now().toISOString(), library })
      log(`[books] refreshed: ${library.current.length} current, ${library.years.reduce((n, y) => n + y.books.length, 0)} read`)
    } catch (error) {
      log(`[books] refresh ${count}/${MAX_ATTEMPTS} failed: ${error instanceof Error ? error.message : error}`)
      const invalidToken = error instanceof HardcoverError && error.status === 401
      if (!invalidToken && count < MAX_ATTEMPTS) {
        setTimer(() => attempt(count + 1, night), RETRY_MS)
        return
      }
    }
    scheduleNight(new Date(Math.max(now().getTime(), night.getTime())))
  }

  const cached = await readCache(dir)
  if (cached && new Date(cached.fetchedAt) >= lastRun(now())) scheduleNight(now())
  else await attempt(1, now())
}
