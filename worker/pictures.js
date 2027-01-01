// VouchForge picture service. Paste this whole file into a Cloudflare Worker and bind a
// KV namespace to it with the variable name PICTURES.
//
// Uploads are public. The Origin check only stops casual use by other websites; anyone can
// still script uploads. To remove one, delete its "i:" and "m:" keys in the KV dashboard.
const site = 'https://pcmmns.github.io'
const maxImage = 300_000
const maxBody = 420_000

const headers = {
  'Access-Control-Allow-Origin': '*',
  'X-Content-Type-Options': 'nosniff',
}
const reply = (status, body, type = 'text/plain', extra = {}) =>
  new Response(body, { status, headers: { ...headers, 'Content-Type': type, ...extra } })

async function readBody(request) {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const chunks = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > maxBody) {
      await reader.cancel().catch(() => {})
      return
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)
  } catch {
    return null
  }
}

function picture(data) {
  if (typeof data !== 'string') return
  let bytes
  try {
    bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  } catch {
    return
  }
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return jpeg && bytes.length <= maxImage ? bytes : undefined
}

async function upload(request, env, origin) {
  if (Number(request.headers.get('Content-Length')) > maxBody) return reply(413, 'Picture is too large.')
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? ''))
    return reply(415, 'Send a JSON upload.')
  const text = await readBody(request)
  if (text === undefined) return reply(413, 'Picture is too large.')
  if (text === null) return reply(400, 'Invalid request encoding.')
  let input
  try {
    input = JSON.parse(text)
  } catch {
    return reply(400, 'Invalid request.')
  }
  const { name, symbol, image } = input ?? {}
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    new TextEncoder().encode(name).length > 32 ||
    typeof symbol !== 'string' ||
    !/^[A-Z0-9]{2,10}$/.test(symbol)
  )
    return reply(400, 'Check the token name and ticker.')
  const bytes = picture(image)
  if (!bytes) return reply(400, 'Use a JPEG picture under 300 KB.')

  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([name, symbol, image])),
  )
  const id = [...new Uint8Array(hash)]
    .slice(0, 16)
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
  // Content-addressed, so an existing entry never changes and repeats cost no writes.
  if (!(await env.PICTURES.get('m:' + id))) {
    await env.PICTURES.put('i:' + id, bytes)
    await env.PICTURES.put(
      'm:' + id,
      JSON.stringify({
        name,
        symbol,
        description: 'Devnet test token made with VouchForge. Not a real token or offer.',
        image: origin + '/i/' + id,
      }),
    )
  }
  return reply(200, JSON.stringify({ uri: origin + '/m/' + id }), 'application/json')
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url)
    const read = pathname.match(/^\/([im])\/([0-9a-f]{32})$/)
    if (read && request.method === 'GET') {
      const [, kind, id] = read
      const value = await env.PICTURES.get(kind + ':' + id, kind === 'i' ? 'arrayBuffer' : 'text')
      if (!value) return reply(404, 'Not found.')
      return reply(200, value, kind === 'i' ? 'image/jpeg' : 'application/json', {
        'Cache-Control': 'public, max-age=3600',
      })
    }
    if (pathname !== '/upload') return reply(404, 'Not found.')
    if (request.headers.get('Origin') !== site) return reply(403, 'Not allowed.')
    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: { ...headers, 'Access-Control-Allow-Headers': 'Content-Type' },
      })
    if (request.method !== 'POST') return reply(405, 'Not allowed.')
    try {
      return await upload(request, env, origin)
    } catch {
      return reply(503, 'Could not save the picture. Try again later.')
    }
  },
}
