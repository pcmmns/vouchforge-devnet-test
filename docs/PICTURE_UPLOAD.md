# Public token pictures

The devnet launchpad can upload an optional token picture to the Cloudflare Worker named
`vouchforge-pictures`. The worker writes to the `pictures` KV namespace through the `PICTURES`
binding. The deployed site origin is pinned in `worker/pictures.js`; the worker URL is pinned in
`lib/uploads.mjs` and added to the site's generated Content Security Policy.

## Image handling

- The browser accepts JPEG, PNG and WebP, center-crops to a square, and re-encodes to JPEG.
- Input files over 20 MB are rejected before decoding. The browser compresses the output to at
  most 300 KB and 512 by 512 pixels.
- The worker accepts JPEG bytes only, validates the name and ticker, and stores a content-addressed
  image and JSON metadata file. Repeating the same upload does not rewrite the KV entries.
- The metadata, image and their URLs are public. Upload only images you have permission to share.
- The proof page only displays images served by this Worker; it does not fetch arbitrary metadata
  image URLs.

## Operations and limits

The `Origin` check permits uploads from the configured GitHub Pages site, but it is not
authentication: a script or direct HTTP client can forge that header. The endpoint is public and
does not currently have per-user identity or a rate-limit binding. Monitor Worker requests and KV
usage in Cloudflare. If abuse or unexpected usage occurs, disable the upload button by setting
`uploadOrigin` to an empty string in `lib/uploads.mjs`, then build and deploy the site.

Each metadata ID maps to `m:<id>` and its image to `i:<id>` in KV. To remove an upload, delete both
keys in the `pictures` namespace. Existing token metadata on Solana remains unchanged; deleting
the KV entries makes its hosted picture unavailable.

Uploads are enabled only for the devnet test site. This configuration does not enable mainnet
launches.
