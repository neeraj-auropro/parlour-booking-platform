// Shared texts: the language picker, the tab bar and words every area uses (CONVENTIONS.md §3).
export const sharedEn = {
  // ── Language picker (LNG-001) ──
  'lang.buttonLabel': 'Language: {name}. Change language',
  'lang.menuLabel': 'Choose a language',
  'lang.rowLabel': 'Language',

  // ── Customer tab bar (LNG-001) ──
  'nav.mainLabel': 'Main',
  'nav.home': 'Home',
  'nav.services': 'Services',
  'nav.bookings': 'Bookings',
  'nav.me': 'Me',

  // ── Common (LNG-001) ──
  'common.retryHint': 'Check your connection and try again.',

  // ── Common (LNG-002) ──
  'common.loading': 'Loading',
  'common.retry': 'Try again',
  'common.closeLabel': 'Close',
  'common.goHome': 'Go home',
  'common.save': 'Save',
  'common.saved': 'Saved.',
  'common.signOut': 'Sign out',
  'common.continue': 'Continue',
  'common.myBookings': 'My bookings',
  'common.bookAgain': 'Book again',
  'common.gotIt': 'Got it',
  'common.closed': 'Closed',
  'error.title': 'Something went wrong',
  'error.body': 'This part of the app hit a problem. Your bookings are safe. Please try again.',
  'error.saveFailed': "Couldn't save. Check your connection and try again.",
  'error.offline': "You're offline. Booking needs internet — you can still look around.",
  'error.notFound.title': "This page isn't here",
  'error.notFound.text': 'The link may be old. Everything else still works.',
  'nav.gallery': 'Gallery',

  // ── LNG-002 group A (app shell, install, sign-in, profile) ──
  'error.loadFailed': "Couldn't load.",
  // ── end A ──

  // ── LNG-002 group B (menu, pick a time, details, review & request) ──
  // How long a visit takes: "45 min", "1 hr", "2 hr 15 min" (formatMinutes in booking/packages.ts)
  'common.duration.minutes_one': '{count} min',
  'common.duration.minutes_other': '{count} min',
  'common.duration.hours_one': '{count} hr',
  'common.duration.hours_other': '{count} hr',
  'common.duration.hoursMinutes': '{hours} {minutes}',
  // ── end B ──

  // ── LNG-002 group C (status, change time, my bookings, book again, review) ──
  // ── end C ──

  // ── LNG-002 group D (gallery, bell, notifications, push offer) ──
  'common.notifications.openLabel': 'Notifications',
  'common.notifications.unreadLabel_one': 'Notifications, {count} unread',
  'common.notifications.unreadLabel_other': 'Notifications, {count} unread',
  'common.notifications.loadFailed': "Couldn't load notifications.",
  'common.notifications.empty': 'No notifications yet',
  'common.notifications.new': 'New',
  'common.notifications.when': '{date} · {time}',
  'common.ago.justNow': 'Just now',
  'common.ago.minutes_one': '{count} min ago',
  'common.ago.minutes_other': '{count} min ago',
  'common.ago.hours_one': '{count} h ago',
  'common.ago.hours_other': '{count} h ago',
  // ── end D ──
} as const
