import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/pictures.js'
import { pictureUrl, shrinkPicture, uploadPicture } from '../app/picture'

const origin = 'https://pictures.example.workers.dev'
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')

function service() {
  const store = new Map<string, unknown>()
  const env = {
    PICTURES: {
      get: async (key: string) => store.get(key) ?? null,
      put: async (key: string, value: unknown) => void store.set(key, value),
    },
  }
  const call = (path: string, init?: RequestInit) => worker.fetch(new Request(origin + path, init), env)
  const upload = (body: object, from = 'https://pcmmns.github.io') =>
    call('/upload', { method: 'POST', headers: { Origin: from }, body: JSON.stringify(body) })
  return { store, call, upload }
}

test('a picture upload returns an info file that points at the same picture', async (t) => {
  const { call, upload } = service()
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) =>
    upload(JSON.parse(String(init.body))),
  )
  const uri = await uploadPicture({ name: 'Test coin', symbol: 'TEST' }, 'data:image/jpeg;base64,' + jpeg, origin)
  const info = (await (await call(new URL(uri).pathname)).json()) as { name: string; image: string }
  assert.equal(info.name, 'Test coin')
  assert.equal(info.image, pictureUrl(uri, origin))
  const image = await call(new URL(info.image).pathname)
  assert.equal(image.headers.get('Content-Type'), 'image/jpeg')
  assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'), jpeg)
})

test('the picture service rejects other sites, non-JPEG and oversized uploads', async () => {
  const { store, upload } = service()
  const token = { name: 'Test coin', symbol: 'TEST' }
  assert.equal((await upload({ ...token, image: jpeg }, 'https://evil.example')).status, 403)
  const html = Buffer.from('<script>').toString('base64')
  assert.equal((await upload({ ...token, image: html })).status, 400)
  const large = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300_000)])
  assert.equal((await upload({ ...token, image: large.toString('base64') })).status, 400)
  assert.equal(store.size, 0)
})

test('only info files on our own service get a picture', () => {
  const id = 'a'.repeat(32)
  assert.equal(pictureUrl(origin + '/m/' + id, origin), origin + '/i/' + id)
  assert.equal(pictureUrl('https://evil.example/m/' + id, origin), '')
  assert.equal(pictureUrl(origin + '/m/../' + id, origin), '')
  assert.equal(pictureUrl(origin + '/m/' + id, ''), '')
})

test('picture processing releases the bitmap when the browser cannot prepare a canvas', async () => {
  const previousBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap')
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  let closed = false
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    value: async () => ({ width: 10, height: 10, close: () => { closed = true } }),
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => null }) },
  })
  try {
    await assert.rejects(shrinkPicture(new File([], 'test.png')), /different browser/)
    assert.equal(closed, true)
  } finally {
    if (previousBitmap) Object.defineProperty(globalThis, 'createImageBitmap', previousBitmap)
    else Reflect.deleteProperty(globalThis, 'createImageBitmap')
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
