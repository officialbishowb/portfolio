export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return

  const token = process.env.HARDCOVER_TOKEN
  if (!token) {
    console.warn("[books] HARDCOVER_TOKEN is not set, the library will not be refreshed")
    return
  }

  const { startNightlyRefresh } = await import("./lib/books-cache")
  const { fetchLibrary } = await import("./lib/hardcover")
  // Not awaited: a slow API must not delay server start.
  void startNightlyRefresh({ load: () => fetchLibrary(token) })
}
