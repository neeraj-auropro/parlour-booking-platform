// Launch data with one broken value (a service of 20 minutes when slots are every 15), for the launch seed's tests.
import * as launch from '../../../scripts/launch-data.mjs'

export const { READY, settings, categories, packages, offers } = launch
export const services = launch.services.map((s, i) => (i === 0 ? { ...s, minutes: 20 } : s))
