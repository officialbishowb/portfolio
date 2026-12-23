import { connection } from "next/server"
import BookShelves, { type Section } from "@/components/book-shelves"
import { readCache } from "@/lib/nightly-cache"
import type { Library } from "@/lib/hardcover"

function toSections({ current, years }: Library): Section[] {
  return [
    { key: "current", title: "Currently Reading", kind: "current" as const, books: current },
    ...years.map(({ year, books }) => ({
      key: year ? `year-${year}` : "undated",
      title: year ? `${year} Reads` : "Undated",
      kind: "read" as const,
      books,
    })),
  ].filter((section) => section.books.length > 0)
}

export default async function BooksPage() {
  // Read the cache per request; never prerender it into the build.
  await connection()
  const cached = await readCache<Library>("books")
  const sections = cached ? toSections(cached.data) : []

  return (
    <main className="py-20 md:py-28">
      <div className="ds-container">
        <header className="mb-12">
          <p className="ds-label-accent mb-4">Books</p>
          <h1 className="ds-h1 mb-4">My Library</h1>
          <p className="ds-body-lg max-w-2xl">
            Reading is how I learn outside of code (mostly). These are the books I&apos;m reading and have read, synced
            from my <a href="https://hardcover.app/@officialbishowb" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              Hardcover
            </a> library.
          </p>
        </header>

        {sections.length > 0 ? (
          <BookShelves sections={sections} />
        ) : (
          <p className="text-muted-foreground">The library isn&apos;t available right now. Please check back later.</p>
        )}
      </div>
    </main>
  )
}
