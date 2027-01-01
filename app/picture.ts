import { uploadOrigin } from '../lib/uploads.mjs'

/** The picture for a token whose info file is on our own service. Other links are never loaded. */
export function pictureUrl(uri: string, origin = uploadOrigin) {
  const id = origin && uri.startsWith(origin + '/m/') ? uri.slice(origin.length + 3) : ''
  return /^[0-9a-f]{32}$/.test(id) ? origin + '/i/' + id : ''
}

/** Center-crops to a small JPEG. Re-encoding also drops location and camera data. */
export async function shrinkPicture(file: File) {
  const image = await createImageBitmap(file).catch(() => {
    throw Error('Could not read that picture. Try a different one.')
  })
  try {
    const side = Math.min(image.width, image.height)
    if (!side) throw Error('That picture is empty. Try a different one.')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(side, 512)
    const context = canvas.getContext('2d')
    if (!context) throw Error('Could not prepare that picture. Try a different browser.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    return canvas.toDataURL('image/jpeg', 0.82)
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
