// Live check: the passport of a token's creator must list that token.
import { passportPath, readPassport } from '../lib/passport.ts'
import { rpc } from '../devkit/rpc.ts'

const mint = process.env.CHECK_MINT ?? ''
const history = await rpc('getSignaturesForAddress', [mint, { limit: 1000, commitment: 'confirmed' }])
const first = history.filter((e) => !e.err).at(-1)
if (!first) throw Error('No devnet history for this mint.')
const tx = await rpc('getTransaction', [
  first.signature,
  { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 },
])
const creator = tx.transaction.message.accountKeys[0].pubkey
const passport = await readPassport(creator)
if (!passport.launches.some((l) => l.mint === mint)) {
  console.log(`FAIL Creator passport: ${creator} does not list ${mint}`)
  process.exitCode = 1
} else console.log(`PASS Creator passport: ${passportPath(creator)} lists ${mint}`)
