// Telugu: AI DRAFT, not yet reviewed by a native speaker (docs/GO-LIVE.md). Never claim otherwise.
import type { sharedEn } from './shared.en'

export const sharedTe: Record<keyof typeof sharedEn, string> = {
  // ── Language picker (LNG-001) ──
  'lang.buttonLabel': 'భాష: {name}. భాష మార్చండి',
  'lang.menuLabel': 'భాషను ఎంచుకోండి',
  'lang.rowLabel': 'భాష',

  // ── Customer tab bar (LNG-001) ──
  'nav.mainLabel': 'ప్రధాన',
  'nav.home': 'హోమ్',
  'nav.services': 'సేవలు',
  'nav.bookings': 'బుకింగ్‌లు',
  'nav.me': 'నేను',

  // ── Common (LNG-001) ──
  'common.retryHint': 'మీ ఇంటర్నెట్ కనెక్షన్ చూసి మళ్ళీ ప్రయత్నించండి.',

  // ── Common (LNG-002) ──
  'common.loading': 'లోడ్ అవుతోంది',
  'common.retry': 'మళ్ళీ ప్రయత్నించండి',
  'common.closeLabel': 'మూసివేయండి',
  'common.goHome': 'హోమ్‌కి వెళ్ళండి',
  'common.save': 'సేవ్ చేయండి',
  'common.saved': 'సేవ్ అయింది.',
  'common.signOut': 'సైన్ అవుట్',
  'common.continue': 'ముందుకు',
  'common.myBookings': 'నా బుకింగ్‌లు',
  'common.bookAgain': 'మళ్ళీ బుక్ చేయండి',
  'common.gotIt': 'సరే',
  'common.closed': 'మూసి ఉంటుంది',
  'error.title': 'ఏదో పొరపాటు జరిగింది',
  'error.body': 'యాప్‌లో ఈ భాగంలో సమస్య వచ్చింది. మీ బుకింగ్‌లు భద్రంగా ఉన్నాయి. దయచేసి మళ్ళీ ప్రయత్నించండి.',
  'error.saveFailed': 'సేవ్ కాలేదు. మీ ఇంటర్నెట్ కనెక్షన్ చూసి మళ్ళీ ప్రయత్నించండి.',
  'error.offline': 'ఇంటర్నెట్ కనెక్షన్ లేదు. బుకింగ్‌కి ఇంటర్నెట్ కావాలి — అయినా మీరు మిగతావి చూడవచ్చు.',
  'error.notFound.title': 'ఈ పేజీ దొరకలేదు',
  'error.notFound.text': 'లింక్ పాతది అయి ఉండొచ్చు. మిగతావన్నీ బాగానే పని చేస్తున్నాయి.',
  'nav.gallery': 'గ్యాలరీ',

  // ── LNG-002 group A (app shell, install, sign-in, profile) ──
  'error.loadFailed': 'లోడ్ కాలేదు.',
  // ── end A ──

  // ── LNG-002 group B (menu, pick a time, details, review & request) ──
  // How long a visit takes: "45 min", "1 hr", "2 hr 15 min" (formatMinutes in booking/packages.ts)
  'common.duration.minutes_one': '{count} నిమిషం',
  'common.duration.minutes_other': '{count} నిమిషాలు',
  'common.duration.hours_one': '{count} గంట',
  'common.duration.hours_other': '{count} గంటలు',
  'common.duration.hoursMinutes': '{hours} {minutes}',
  // ── end B ──

  // ── LNG-002 group C (status, change time, my bookings, book again, review) ──
  // ── end C ──

  // ── LNG-002 group D (gallery, bell, notifications, push offer) ──
  'common.notifications.openLabel': 'నోటిఫికేషన్లు',
  'common.notifications.unreadLabel_one': 'నోటిఫికేషన్లు, చదవనిది {count}',
  'common.notifications.unreadLabel_other': 'నోటిఫికేషన్లు, చదవనివి {count}',
  'common.notifications.loadFailed': 'నోటిఫికేషన్లు లోడ్ కాలేదు.',
  'common.notifications.empty': 'ఇంకా నోటిఫికేషన్లు ఏవీ లేవు',
  'common.notifications.new': 'కొత్తది',
  'common.notifications.when': '{date} · {time}',
  'common.ago.justNow': 'ఇప్పుడే',
  'common.ago.minutes_one': '{count} నిమిషం క్రితం',
  'common.ago.minutes_other': '{count} నిమిషాల క్రితం',
  'common.ago.hours_one': '{count} గంట క్రితం',
  'common.ago.hours_other': '{count} గంటల క్రితం',
  // ── end D ──
}
