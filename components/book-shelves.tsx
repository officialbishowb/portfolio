"use client"

import { useEffect, useState } from "react"
import { BookOpen, BookMarked, ChevronDown } from "lucide-react"
import type { Book } from "@/lib/hardcover"

export interface Section {
  key: string
  title: string
  kind: "current" | "read"
  books: Book[]
}

const STORAGE_KEY = "books-sections-collapsed"

function useSectionPrefs() {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [restored, setRestored] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) setCollapsed(JSON.parse(raw))
    } catch {}
    setRestored(true)
  }, [])

  useEffect(() => {
    if (!restored) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(collapsed))
    } catch {}
  }, [collapsed, restored])

  return { collapsed, setCollapsed }
}

function BookCard({ book }: { book: Book }) {
  const content = (
    <>
      <div className="h-40 w-[98px] shrink-0 overflow-hidden rounded-sm bg-secondary shadow-md">
        {book.cover && (
          <img
            src={book.cover}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        )}
      </div>
      <div className="min-w-0">
        <p className="mb-1.5 break-words text-[0.95rem] font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
          {book.title}
        </p>
        {book.authors.length > 0 && <p className="text-[0.8125rem] opacity-75">{book.authors.join(", ")}</p>}
      </div>
    </>
  )
  const className = "ds-card group flex items-start gap-4 p-5"

  return book.slug ? (
    <a
      href={`https://hardcover.app/books/${book.slug}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`${className} transition-all hover:-translate-y-0.5 hover:border-primary/30`}
    >
      {content}
    </a>
  ) : (
    <div className={className}>{content}</div>
  )
}

export default function BookShelves({ sections }: { sections: Section[] }) {
  const { collapsed, setCollapsed } = useSectionPrefs()

  return sections.map((section) => {
    const isCollapsed = collapsed[section.key] ?? true
    const Icon = section.kind === "current" ? BookMarked : BookOpen

    return (
      <details
        key={section.key}
        open={!isCollapsed}
        onToggle={(e) => {
          const open = e.currentTarget.open
          setCollapsed((s) => ({ ...s, [section.key]: !open }))
        }}
        className="ds-card mb-6 overflow-hidden last:mb-0"
      >
        <summary className="flex min-h-16 cursor-pointer select-none items-center justify-between px-6 py-4 transition-colors hover:bg-secondary [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-primary/10 p-2">
              <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
            </div>
            <span className="text-lg font-semibold text-foreground">{section.title}</span>
            <span className="ds-chip border-primary/40 text-primary">{section.books.length}</span>
          </div>
          <ChevronDown
            className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${isCollapsed ? "" : "rotate-180"}`}
            aria-hidden="true"
          />
        </summary>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-6 px-6 pb-6 pt-4">
          {section.books.map((book, i) => (
            <BookCard key={`${i}-${book.title}`} book={book} />
          ))}
        </div>
      </details>
    )
  })
}
