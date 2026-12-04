import axe from 'axe-core'

// Accessibility violations in a rendered subtree. Colour contrast is off: jsdom has no layout or
// computed colours, and token contrast is proved by FND-003 V-2. `region` (page content inside
// landmarks) is off for components rendered on their own; screen tests enable it (`page: true`).
export async function axeViolations(node: Element = document.body, { page = false } = {}): Promise<string[]> {
  const result = await axe.run(node, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: page } },
  })
  return result.violations.map((v) => `${v.id}: ${v.help} (${String(v.nodes.length)})`)
}
