import { describe, expect, test } from "bun:test"
import { fetchLibrary, HardcoverError, toShelves } from "./hardcover"

const row = (over: Record<string, unknown> = {}, book: Record<string, unknown> = {}) => ({
  status_id: 3,
  last_read_date: "2026-03-01",
  date_added: "2026-01-01",
  book: {
    title: "Dune",
    slug: "dune",
    cached_image: { url: "https://assets.hardcover.app/dune.jpg" },
    cached_contributors: [{ author: { name: "Frank Herbert" }, contribution: null }],
    ...book,
  },
  ...over,
})

const reply = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe("toShelves", () => {
  test("maps a book to title, slug, cover and authors", () => {
    expect(toShelves([row()]).years[0].books[0]).toEqual({
      title: "Dune",
      slug: "dune",
      cover: "https://assets.hardcover.app/dune.jpg",
      authors: ["Frank Herbert"],
    })
  })

  test("puts status 2 into current and ignores other statuses", () => {
    const shelves = toShelves([row({ status_id: 2 }), row({ status_id: 1 })])
    expect(shelves.current).toHaveLength(1)
    expect(shelves.years).toEqual([])
  })

  test("groups read books by year, newest first, undated last", () => {
    const shelves = toShelves([
      row({ last_read_date: null }),
      row({ last_read_date: "2025-05-05" }),
      row({ last_read_date: "2026-01-01" }),
    ])
    expect(shelves.years.map((y) => y.year)).toEqual([2026, 2025, null])
  })

  test("orders books within a year by read date, oldest first", () => {
    const shelves = toShelves([
      row({ last_read_date: "2026-06-01" }, { title: "B" }),
      row({ last_read_date: "2026-02-01" }, { title: "A" }),
    ])
    expect(shelves.years[0].books.map((b) => b.title)).toEqual(["A", "B"])
  })

  test("tolerates missing cover and contributors", () => {
    const book = toShelves([row({}, { cached_image: {}, cached_contributors: null })]).years[0].books[0]
    expect(book.cover).toBeNull()
    expect(book.authors).toEqual([])
  })

  test("leaves out non-author contributors such as translators", () => {
    const book = toShelves([
      row({}, {
        cached_contributors: [
          { author: { name: "A" }, contribution: null },
          { author: { name: "T" }, contribution: "Translator" },
        ],
      }),
    ]).years[0].books[0]
    expect(book.authors).toEqual(["A"])
  })
})

describe("fetchLibrary", () => {
  test("sends one authorized POST and accepts me as an array", async () => {
    const calls: [string, RequestInit][] = []
    const spy = (async (url: string, init: RequestInit) => {
      calls.push([url, init])
      return new Response(JSON.stringify({ data: { me: [{ username: "u", user_books: [row()] }] } }))
    }) as unknown as typeof fetch

    const library = await fetchLibrary("abc", spy)

    expect(calls).toHaveLength(1)
    expect(calls[0][0]).toBe("https://api.hardcover.app/v1/graphql")
    expect((calls[0][1].headers as Record<string, string>).authorization).toBe("Bearer abc")
    expect(String(calls[0][1].body)).toContain("privacy_setting_id: {_eq: 1}")
    expect(String(calls[0][1].body)).not.toContain("private_notes")
    expect(library.username).toBe("u")
    expect(library.years).toHaveLength(1)
  })

  test("does not double the Bearer prefix", async () => {
    let auth = ""
    const spy = (async (_: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).authorization
      return new Response(JSON.stringify({ data: { me: { username: "u", user_books: [] } } }))
    }) as unknown as typeof fetch
    await fetchLibrary("Bearer abc", spy)
    expect(auth).toBe("Bearer abc")
  })

  test("throws with the status on HTTP errors", async () => {
    const error = await fetchLibrary("x", reply({}, 401)).catch((e) => e)
    expect(error).toBeInstanceOf(HardcoverError)
    expect(error.status).toBe(401)
  })

  test("includes the reason from the error body", async () => {
    const body = { error: "insufficient_scope", scope: "read:library" }
    await expect(fetchLibrary("x", reply(body, 403))).rejects.toThrow("read:library")
  })

  test("throws on GraphQL errors in a 200 body", async () => {
    await expect(fetchLibrary("x", reply({ errors: [{ message: "nope" }] }))).rejects.toThrow("nope")
  })

  test("throws when the response has no user", async () => {
    await expect(fetchLibrary("x", reply({ data: { me: [] } }))).rejects.toThrow()
  })
})
