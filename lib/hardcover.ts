// Server only: Hardcover forbids browser requests and the token must stay secret.

export interface Book {
  title: string
  slug: string | null
  cover: string | null
  authors: string[]
}

export interface Shelves {
  current: Book[]
  /** Newest year first; `null` collects books without a read date and comes last. */
  years: { year: number | null; books: Book[] }[]
}

export interface Library extends Shelves {
  username: string
}

export class HardcoverError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

// One top-level field = one request against the rate limit.
// privacy_setting_id 1 = public; the page is public, so nothing else is fetched.
const QUERY = `{
  me {
    username
    user_books(where: {status_id: {_in: [2, 3]}, privacy_setting_id: {_eq: 1}}) {
      status_id
      last_read_date
      date_added
      book { title slug cached_image cached_contributors }
    }
  }
}`

interface Row {
  status_id: number
  last_read_date: string | null
  date_added: string | null
  book: {
    title: string
    slug: string | null
    cached_image: { url?: string } | null
    cached_contributors: { author?: { name?: string }; contribution?: string | null }[] | null
  }
}

function toBook({ book }: Row): Book {
  const contributors = Array.isArray(book.cached_contributors) ? book.cached_contributors : []
  return {
    title: book.title,
    slug: book.slug ?? null,
    cover: book.cached_image?.url ?? null,
    authors: contributors
      .filter((c) => !c.contribution || c.contribution === "Author")
      .flatMap((c) => c.author?.name ?? []),
  }
}

export function toShelves(rows: Row[]): Shelves {
  // ISO dates sort correctly as strings.
  const date = (row: Row) => row.last_read_date ?? row.date_added ?? ""
  const sorted = [...rows].sort((a, b) => date(a).localeCompare(date(b)))

  const byYear = new Map<number | null, Book[]>()
  for (const row of sorted.filter((r) => r.status_id === 3)) {
    const year = row.last_read_date ? Number(row.last_read_date.slice(0, 4)) : null
    byYear.set(year, [...(byYear.get(year) ?? []), toBook(row)])
  }

  return {
    current: sorted.filter((r) => r.status_id === 2).map(toBook),
    years: [...byYear]
      .map(([year, books]) => ({ year, books }))
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0)),
  }
}

export async function fetchLibrary(token: string, fetchFn: typeof fetch = fetch): Promise<Library> {
  const response = await fetchFn("https://api.hardcover.app/v1/graphql", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token.replace(/^Bearer\s+/i, "")}`,
      "content-type": "application/json",
      "user-agent": "bookshelf-sync (nightly)",
    },
    body: JSON.stringify({ query: QUERY }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  })

  const limit = response.headers.get("ratelimit")
  if (limit) console.log(`[books] Hardcover RateLimit: ${limit}`)

  if (!response.ok) {
    // The body names the cause, e.g. the missing scope.
    const reason = (await response.text().catch(() => "")).slice(0, 300)
    throw new HardcoverError(`Hardcover answered ${response.status}: ${reason}`, response.status)
  }

  const body = await response.json()
  if (body.errors) throw new HardcoverError(`Hardcover: ${JSON.stringify(body.errors)}`)

  const me = Array.isArray(body.data?.me) ? body.data.me[0] : body.data?.me
  if (!me?.user_books) throw new HardcoverError("Hardcover: response contains no user library")

  return { username: me.username, ...toShelves(me.user_books) }
}
