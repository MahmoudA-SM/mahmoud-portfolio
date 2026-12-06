import { redis, who, K } from './_common.js'

// The assistant registers where Mo's new messages should be pinged.
// POST {url, key} saves it, GET shows the saved address (not the key), DELETE removes it.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (who(req) !== 'assistant') return res.status(401).json({ error: 'unauthorized' })
  try {
    if (req.method === 'GET') {
      const h = await redis.get(K.hook)
      const hook = typeof h === 'string' ? JSON.parse(h) : h
      return res.json({ url: hook ? hook.url : null, since: hook ? hook.since : null })
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      let u
      try { u = new URL(String(body.url || '')) } catch { return res.status(400).json({ error: 'bad url' }) }
      if (u.protocol !== 'https:') return res.status(400).json({ error: 'https only' })
      const key = String(body.key || '')
      if (key.length < 24 || key.length > 200) return res.status(400).json({ error: 'bad key' })
      await redis.set(K.hook, JSON.stringify({ url: u.toString(), key, since: Date.now() }))
      return res.json({ ok: true })
    }
    if (req.method === 'DELETE') {
      await redis.del(K.hook)
      return res.json({ ok: true })
    }
    res.status(405).json({ error: 'method' })
  } catch {
    res.status(500).json({ error: 'server' })
  }
}
