// NTF-004: sends one push through Firebase Cloud Messaging's HTTP v1 API, as the Worker's service account.
import type { PushMessage, PushSender } from '../../web-ui/src/shared/pushEvents'

/**
 * `appUrl` is the app's public address (the tap opens appUrl + the booking's path). FCM answers 404 (UNREGISTERED)
 * for a phone that no longer exists: 'gone', not retried. Anything else that isn't OK is a failure (retried once).
 */
export function fcmSender(opts: {
  projectId: string
  appUrl: string
  token: () => Promise<string>
  fetch?: typeof fetch
}): PushSender {
  const call = opts.fetch ?? fetch
  return {
    async send(phone: string, m: PushMessage) {
      const res = await call(`https://fcm.googleapis.com/v1/projects/${opts.projectId}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await opts.token()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: phone,
            notification: { title: m.title, body: m.body },
            data: { link: m.link },
            webpush: { fcm_options: { link: `${opts.appUrl.replace(/\/$/, '')}${m.link}` } },
          },
        }),
      })
      if (res.ok) return 'sent'
      if (res.status === 404 || res.status === 410) return 'gone'
      return 'failed'
    },
  }
}
