import { Suspense } from "react"
import { connection } from "next/server"
import { ArrowUpRight } from "lucide-react"
import type { Project } from "@/lib/github"
import { readCache } from "@/lib/nightly-cache"
import SectionHeading from "./section-heading"

async function ProjectGrid() {
  // Read the cache per request; never prerender it into the build.
  await connection()
  const projects = (await readCache<Project[]>("projects"))?.data ?? []

  if (projects.length === 0) {
    return <p className="text-muted-foreground">The projects aren&apos;t available right now. Please check back later.</p>
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-6">
      {projects.map((p, i) => (
        <article key={`${i}-${p.name}`} className="ds-card flex flex-col gap-4 p-7">
          <p className="ds-label">
            {p.year} · {p.isPrivate ? "Private" : "Public"}
          </p>
          <h3 className="ds-h3">{p.name}</h3>
          {p.description && <p>{p.description}</p>}
          {p.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {p.tags.map((tag) => (
                <span key={tag} className="ds-chip">
                  {tag}
                </span>
              ))}
            </div>
          )}
          {p.link && (
            <a
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-auto inline-flex min-h-11 items-center gap-2 pt-3 font-medium text-primary hover:text-primary-hover"
            >
              View project <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </a>
          )}
        </article>
      ))}
    </div>
  )
}

export default function Projects() {
  return (
    <section id="projects" className="ds-section">
      <div className="ds-container">
        <SectionHeading
          index="01"
          label="Projects"
          title="Things I build after hours."
          intro={
            <>
              These are side projects. Nobody asked for them; I built them because I needed them, or because I
              wanted to understand how something works. Some are finished, most are{" "}
              <span className="text-foreground">still evolving</span>.
            </>
          }
        />

        {/* Own boundary, so the rest of the page does not wait behind app/loading.tsx. */}
        <Suspense fallback={null}>
          <ProjectGrid />
        </Suspense>

        <p className="mt-10">
          More on{" "}
          <a href="https://github.com/officialbishowb" target="_blank" rel="noopener noreferrer" className="ds-link">
            GitHub
          </a>
          , including the small ones I probably never finished.
        </p>
      </div>
    </section>
  )
}
