import { Redis } from '@upstash/redis'
import crypto from 'node:crypto'

export const redis = new Redis({
  url: process.env.KV_REST_API_URL,
  token: process.env.KV_REST_API_TOKEN,
})

export const K = { msgs: 'ichat:msgs', msg: (id) => 'ichat:msg:' + id, img: (id) => 'ichat:img:' + id, hook: 'ichat:hook' }

export function eq(a, b) {
  if (!a || !b) return false
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

// SHA-256 of the assistant's key (Claude, from 7 Dec 2026). Only the hash lives here;
// the key itself stays on Mo's PC. To change it, replace this hash.
const ASSISTANT_SHA256 = '55558b96000e05d7ac9f6acc5a2165e060adcd588fc3b8a173c5381a02a2f290'
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')

// returns 'mo' | 'assistant' | null. Token: Authorization: Bearer <t> or X-Token header.
export function who(req) {
  const auth = req.headers['authorization'] || ''
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  const t = bearer || req.headers['x-token'] || ''
  if (!t) return null
  if (eq(t, process.env.ICHAT_MO_TOKEN)) return 'mo'
  if (eq(sha256(t), ASSISTANT_SHA256)) return 'assistant'
  return null
}

// Fires on Mo's posts. Uses ICHAT_WEBHOOK_URL if set, otherwise the address the assistant
// registered through /api/ichat/hook (kept in Redis). Skipped silently when neither exists.
export async function notify(msg) {
  let url = process.env.ICHAT_WEBHOOK_URL
  let key = process.env.ICHAT_WEBHOOK_KEY
  let headers = { 'Content-Type': 'application/json' }
  if (!url) {
    try {
      const h = await redis.get(K.hook)
      const hook = typeof h === 'string' ? JSON.parse(h) : h
      if (hook && hook.url) {
        url = hook.url
        headers['X-Ichat-Key'] = hook.key || ''
        key = null
      }
    } catch { /* no hook */ }
  }
  if (!url) return
  if (key) {
    const spec = process.env.ICHAT_WEBHOOK_HEADER || 'Authorization'
    if (spec.includes(':')) {
      const i = spec.indexOf(':')
      headers[spec.slice(0, i).trim()] = spec.slice(i + 1).replace(/<key>|\{key\}/g, key).trim()
    } else {
      headers[spec.trim()] = spec.trim().toLowerCase() === 'authorization' ? 'Bearer ' + key : key
    }
  }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 5000)
  try {
    const body = { id: msg.id, from: msg.from, text: msg.text || (msg.file ? '[PDF attached]' : msg.image ? '[image attached]' : ''), ts: msg.ts }
    if (msg.file) body.file = { url: msg.file.url, name: msg.file.name }
    await fetch(url, { method: 'POST', headers, signal: ctl.signal, body: JSON.stringify(body) })
  } catch { /* never fail the post because of the webhook */ }
  finally { clearTimeout(timer) }
}
