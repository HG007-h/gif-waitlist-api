import { Resend } from 'resend'

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY
const RESEND_API_KEY = process.env.RESEND_API_KEY
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '*'
const BRAND_NAME = process.env.BRAND_NAME || 'Growth In Finance'
const FROM_EMAIL = process.env.FROM_EMAIL || 'hello@growthinfinance.com'

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null
const goodEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)
const hits = {}

function limited(ip, limit = 20, windowMs = 60_000) {
  const now = Date.now()
  const rec = hits[ip] || { count: 0, ts: now }
  if (now - rec.ts > windowMs) { rec.count = 0; rec.ts = now }
  rec.count++
  hits[ip] = rec
  return rec.count > limit
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOW_ORIGIN)
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

export default async function handler(req, res) {
  cors(res)
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' })

  const ip = (req.headers['x-forwarded-for'] || '').toString().split(',')[0] || req.socket?.remoteAddress || 'unknown'
  if (limited(ip)) return res.status(429).json({ ok: false, error: 'Too many requests' })

  try {
    const { email, name, utm } = req.body || {}
    if (!email || !goodEmail(email)) return res.status(400).json({ ok: false, error: 'Valid email required' })

    const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/waitlist_signups`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates'
      },
      body: JSON.stringify([{ email: email.toLowerCase(), name, utm }])
    })

    if (!dbRes.ok) {
      const detail = await dbRes.text()
      return res.status(500).json({ ok: false, error: 'DB insert failed', detail })
    }

    if (resend) {
      try {
        await resend.emails.send({
          from: `${BRAND_NAME} <${FROM_EMAIL}>`,
          to: email,
          subject: `You're on the waitlist 🎉`,
          html: confirmHtml(BRAND_NAME),
          text: confirmText(BRAND_NAME),
        })
      } catch (e) {
        console.error('Resend error:', e)
      }
    }

    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ ok: false, error: 'Server error' })
  }
}

function confirmHtml(brand) {
  return `
  <div style="font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:24px;">
    <h2>Thanks for joining the ${brand} waitlist! 🎉</h2>
    <p>We’ll email you as soon as we’re ready. In the meantime, reply to this email and tell us what feature you want most.</p>
    <p style="margin-top:24px;color:#6b7280;font-size:12px">— Team ${brand}</p>
  </div>`
}
function confirmText(brand) {
  return `Thanks for joining the ${brand} waitlist! We’ll email you as soon as we’re ready. — Team ${brand}`
}
