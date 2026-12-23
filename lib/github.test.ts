import { describe, expect, test } from "bun:test"
import { fetchProjects, formatName, GitHubError, toProjects } from "./github"

const repo = (over: Record<string, unknown> = {}) => ({
  name: "minimalist_launcher",
  description: "A minimal launcher.",
  topics: ["portfolio", "self-hosted", "kotlin"],
  private: true,
  html_url: "https://github.com/u/minimalist_launcher",
  homepage: null,
  created_at: "2026-02-03T10:00:00Z",
  ...over,
})

describe("formatName", () => {
  test("capitalizes a single word", () => expect(formatName("financeos")).toBe("Financeos"))
  test("turns underscores into spaces and capitalizes each word", () =>
    expect(formatName("minimalist_launcher")).toBe("Minimalist Launcher"))
  test("keeps the case of the other letters", () => expect(formatName("financeOS")).toBe("FinanceOS"))
  test("leaves hyphens alone", () => expect(formatName("my-app")).toBe("My-app"))
  test("ignores stray underscores", () => expect(formatName("_my__app_")).toBe("My App"))
})

describe("toProjects", () => {
  test("maps a repo to exactly the public fields", () => {
    expect(toProjects([repo()])).toEqual([
      {
        name: "Minimalist Launcher",
        year: 2026,
        description: "A minimal launcher.",
        tags: ["self-hosted", "kotlin"],
        isPrivate: true,
        link: null,
      },
    ])
  })

  test("leaves out repos without the portfolio topic", () => {
    expect(toProjects([repo({ topics: ["self-hosted"] }), repo({ topics: undefined })])).toEqual([])
  })

  test("links the website first, then a public repo, never a private repo", () => {
    const link = (over: Record<string, unknown>) => toProjects([repo(over)])[0].link
    expect(link({ homepage: "https://app.example" })).toBe("https://app.example")
    expect(link({ private: false, homepage: "" })).toBe("https://github.com/u/minimalist_launcher")
    expect(link({ homepage: "javascript:alert(1)" })).toBeNull()
  })
})

describe("fetchProjects", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  test("sends an authorized request for the user's own repos", async () => {
    const calls: [string, RequestInit][] = []
    const spy = (async (url: string, init: RequestInit) => {
      calls.push([url, init])
      return json([repo()])
    }) as unknown as typeof fetch

    expect(await fetchProjects("abc", spy)).toHaveLength(1)
    expect(calls).toHaveLength(1)
    const url = new URL(calls[0][0])
    expect(url.origin + url.pathname).toBe("https://api.github.com/user/repos")
    expect(url.searchParams.get("affiliation")).toBe("owner")
    expect((calls[0][1].headers as Record<string, string>).authorization).toBe("Bearer abc")
  })

  test("follows pages until one is not full", async () => {
    const pages = [Array.from({ length: 100 }, () => repo({ topics: [] })), [repo()]]
    let calls = 0
    const spy = (async () => json(pages[calls++])) as unknown as typeof fetch
    expect(await fetchProjects("abc", spy)).toHaveLength(1)
    expect(calls).toBe(2)
  })

  test("throws with status and reason on HTTP errors", async () => {
    const spy = (async () => json({ message: "Bad credentials" }, 401)) as unknown as typeof fetch
    const error = await fetchProjects("x", spy).catch((e) => e)
    expect(error).toBeInstanceOf(GitHubError)
    expect(error.status).toBe(401)
    expect(error.message).toContain("Bad credentials")
  })
})
