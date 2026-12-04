/** Temporary page body until the named story builds the real screen (FND-005 stubs). */
export function Placeholder({ title, story }: { title: string; story: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h1 className="font-heading text-display">{title}</h1>
      <p className="text-muted">This screen arrives with {story}.</p>
    </section>
  )
}
