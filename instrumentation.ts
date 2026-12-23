export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return

  const { startNightlyRefresh } = await import("./lib/nightly-cache")
  // The refreshes are not awaited: a slow API must not delay server start.

  const hardcoverToken = process.env.HARDCOVER_TOKEN
  if (hardcoverToken) {
    const { fetchLibrary } = await import("./lib/hardcover")
    void startNightlyRefresh({
      name: "books",
      load: () => fetchLibrary(hardcoverToken),
      summary: ({ current, years }) =>
        `${current.length} current, ${years.reduce((n, y) => n + y.books.length, 0)} read`,
    })
  } else {
    console.warn("[books] HARDCOVER_TOKEN is not set, the library will not be refreshed")
  }

  const githubToken = process.env.GITHUB_TOKEN
  if (githubToken) {
    const { fetchProjects } = await import("./lib/github")
    void startNightlyRefresh({
      name: "projects",
      load: () => fetchProjects(githubToken),
      summary: (projects) => `${projects.length} with topic "portfolio"`,
    })
  } else {
    console.warn("[projects] GITHUB_TOKEN is not set, the projects will not be refreshed")
  }
}
