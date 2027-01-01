import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/pictures.js'
import { checkPictureUpload } from '../scripts/check-picture-upload.mjs'

test('public picture check uploads and verifies image and metadata', async () => {
  const values = new Map()
  const env = {
    PICTURES: {
      get: async (key) => values.get(key) ?? null,
      put: async (key, value) => values.set(key, value),
    },
  }
  const fetcher = (url, init) => worker.fetch(new Request(url, init), env)
  assert.match(await checkPictureUpload(fetcher), /\/m\/[a-f0-9]{32}$/)
  assert.equal(values.size, 2)
})

test('public picture check fails on an unavailable upload', async () => {
  await assert.rejects(checkPictureUpload(async () => new Response('', { status: 503 })), /HTTP 503/)
})
