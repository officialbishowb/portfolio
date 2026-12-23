import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"

const RUN_HOUR = 3
const TIME_ZONE = "Europe/Vienna"
const RETRY_MS = 60 * 60 * 1000
const MAX_ATTEMPTS = 3

export interface Cached<T> {
  fetchedAt: string
  data: T
}

export const dataDir = () => process.env.DATA_DIR ?? path.join(process.cwd(), "data")

export async function readCache<T>(name: string, dir = dataDir()): Promise<Cached<T> | null> {
  try {
    const cached = JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8"))
    // Files written before the rename to `data` count as missing and are fetched again.
    return cached?.data ? cached : null
  } catch {
    return null
  }
}

export async function writeCache<T>(name: string, dir: string, cached: Cached<T>): Promise<void> {
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, `${name}.json`)
  // Write then rename, so the page never reads a half-written file.
  await writeFile(`${file}.tmp`, JSON.stringify(cached))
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

interface RefreshOptions<T> {
  /** File name in the data directory and log prefix. */
  name: string
  load: () => Promise<T>
  /** Short text for the log after a refresh. */
  summary?: (data: T) => string
  dir?: string
  now?: () => Date
  setTimer?: (fn: () => unknown, ms: number) => void
  log?: (message: string) => void
}

export async function startNightlyRefresh<T>({
  name,
  load,
  summary = () => "ok",
  dir = dataDir(),
  now = () => new Date(),
  setTimer = (fn, ms) => void setTimeout(fn, ms).unref(),
  log = console.log,
}: RefreshOptions<T>): Promise<void> {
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
      const data = await load()
      await writeCache(name, dir, { fetchedAt: now().toISOString(), data })
      log(`[${name}] refreshed: ${summary(data)}`)
    } catch (error) {
      log(`[${name}] refresh ${count}/${MAX_ATTEMPTS} failed: ${error instanceof Error ? error.message : error}`)
      const invalidToken = (error as { status?: number } | null)?.status === 401
      if (!invalidToken && count < MAX_ATTEMPTS) {
        setTimer(() => attempt(count + 1, night), RETRY_MS)
        return
      }
    }
    scheduleNight(new Date(Math.max(now().getTime(), night.getTime())))
  }

  const cached = await readCache<T>(name, dir)
  if (cached && new Date(cached.fetchedAt) >= lastRun(now())) scheduleNight(now())
  else await attempt(1, now())
}
