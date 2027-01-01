import { pathToFileURL } from 'node:url'

const origin = 'https://vouchforge-pictures.peyton-cummins.workers.dev'
// A one-pixel synthetic JPEG; this creates a public, reusable test record in KV.
const image =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJ+AD//Z'

export async function checkPictureUpload(fetcher = fetch) {
  const request = (url, init = {}) =>
    fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20000) })
  const upload = await request(`${origin}/upload`, {
    method: 'POST',
    headers: { Origin: 'https://pcmmns.github.io', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'VouchForge QA', symbol: 'VFQA', image }),
  })
  if (!upload.ok) throw Error(`Upload returned HTTP ${upload.status}`)
  const { uri } = await upload.json()
  const prefix = `${origin}/m/`
  if (typeof uri !== 'string' || !uri.startsWith(prefix) || !/^[0-9a-f]{32}$/.test(uri.slice(prefix.length)))
    throw Error('Upload returned an unexpected metadata URL')
  const metadataResponse = await request(uri)
  if (!metadataResponse.ok) throw Error(`Metadata returned HTTP ${metadataResponse.status}`)
  const metadata = await metadataResponse.json()
  const imageUrl = `${origin}/i/${uri.slice(prefix.length)}`
  if (metadata.name !== 'VouchForge QA' || metadata.symbol !== 'VFQA' || metadata.image !== imageUrl)
    throw Error('Uploaded metadata does not match the test image')
  const picture = await request(imageUrl)
  if (!picture.ok) throw Error(`Picture returned HTTP ${picture.status}`)
  if (picture.headers.get('content-type')?.split(';')[0] !== 'image/jpeg')
    throw Error('Picture has an unexpected content type')
  if (!Buffer.from(await picture.arrayBuffer()).equals(Buffer.from(image, 'base64')))
    throw Error('Downloaded picture differs from the uploaded picture')
  return uri
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(`PASS Public test picture and metadata: ${await checkPictureUpload()}`)
  } catch (error) {
    console.error(`FAIL Public picture upload: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
