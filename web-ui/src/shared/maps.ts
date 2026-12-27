// The parlour on Google Maps: a search for its name and area (no coordinates are stored, no API key; C-049).
// Plain TypeScript, so the Worker's reminders (NTF-005) use the same link as the home page's Get directions.
export function mapsHref(name: string, area: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${area}`)}`
}
