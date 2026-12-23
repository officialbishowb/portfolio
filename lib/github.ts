// Server only: the token must stay secret, and most repos are private.

/** Repos with this topic are shown; the topic itself is not. */
const TOPIC = "portfolio"
const PAGE_SIZE = 100

/** Everything in here ends up on the public page. */
export interface Project {
  name: string
  year: number
  description: string | null
  tags: string[]
  isPrivate: boolean
  link: string | null
}

export class GitHubError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

interface Repo {
  name: string
  description: string | null
  topics?: string[]
  private: boolean
  html_url: string
  homepage: string | null
  created_at: string
}

/** minimalist_launcher -> Minimalist Launcher */
export const formatName = (name: string): string =>
  name
    .split("_")
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ")

function toLink(repo: Repo): string | null {
  if (repo.homepage && /^https?:\/\//i.test(repo.homepage)) return repo.homepage
  return repo.private ? null : repo.html_url
}

export const toProjects = (repos: Repo[]): Project[] =>
  repos
    .filter((repo) => repo.topics?.includes(TOPIC))
    .map((repo) => ({
      name: formatName(repo.name),
      year: Number(repo.created_at.slice(0, 4)),
      description: repo.description,
      tags: repo.topics!.filter((topic) => topic !== TOPIC),
      isPrivate: repo.private,
      link: toLink(repo),
    }))

export async function fetchProjects(token: string, fetchFn: typeof fetch = fetch): Promise<Project[]> {
  const repos: Repo[] = []
  for (let page = 1; ; page++) {
    const response = await fetchFn(
      `https://api.github.com/user/repos?affiliation=owner&sort=created&direction=desc&per_page=${PAGE_SIZE}&page=${page}`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "portfolio-sync (nightly)",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      },
    )
    if (!response.ok) {
      const reason = (await response.text().catch(() => "")).slice(0, 300)
      throw new GitHubError(`GitHub answered ${response.status}: ${reason}`, response.status)
    }

    const batch: Repo[] = await response.json()
    repos.push(...batch)
    if (batch.length < PAGE_SIZE) return toProjects(repos)
  }
}
