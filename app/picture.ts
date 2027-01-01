import { uploadOrigin } from '../lib/uploads.mjs'

/** The picture for a token whose info file is on our own service. Other links are never loaded. */
export function pictureUrl(uri: string, origin = uploadOrigin) {
  const id = origin && uri.startsWith(origin + '/m/') ? uri.slice(origin.length + 3) : ''
  return /^[0-9a-f]{32}$/.test(id) ? origin + '/i/' + id : ''
}

/** Center-crops to a small JPEG. Re-encoding also drops location and camera data. */
export async function shrinkPicture(file: File) {
  if (file.size > 20_000_000) throw Error('That picture is over 20 MB. Choose a smaller file.')
  const image = await createImageBitmap(file).catch(() => {
    throw Error('Could not read that picture. Try a different one.')
  })
  try {
    const crop = Math.min(image.width, image.height)
    if (!crop) throw Error('That picture is empty. Try a different one.')
    const size = Math.min(crop, 512)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw Error('Could not prepare that picture. Try a different browser.')
    for (const [scale, quality] of [[1, 0.82], [0.75, 0.78], [0.5, 0.72], [0.375, 0.65]] as const) {
      const target = Math.max(128, Math.floor(size * scale))
      canvas.width = canvas.height = target
      context.fillStyle = '#fff'
      context.fillRect(0, 0, target, target)
      context.drawImage(
        image,
        (image.width - crop) / 2,
        (image.height - crop) / 2,
        crop,
        crop,
        0,
        0,
        target,
        target,
      )
      const result = canvas.toDataURL('image/jpeg', quality)
      const bytes = Math.ceil(((result.length - result.indexOf(',') - 1) * 3) / 4)
      if (bytes <= 300_000) return result
    }
    throw Error('That picture could not be compressed enough. Choose a simpler image.')
  } finally {
    image.close()
  }
}

export async function uploadPicture(
  token: { name: string; symbol: string },
  picture: string,
  origin = uploadOrigin,
) {
  const response = await fetch(origin + '/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: token.name,
      symbol: token.symbol,
      image: picture.slice(picture.indexOf(',') + 1),
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => {
    throw Error('Could not upload the picture. Check your connection and try again.')
  })
  if (!response.ok) throw Error(await response.text())
  const { uri } = (await response.json()) as { uri?: unknown }
  if (typeof uri !== 'string' || !pictureUrl(uri, origin))
    throw Error('The picture service sent an unexpected reply.')
  return uri
}
