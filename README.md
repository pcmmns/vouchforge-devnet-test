# vouchforge-devnet-test

This repository is an experimental devnet-only test site. Its Pump launch flow has not received an independent security audit. Use a separate test wallet and test SOL only.

VouchForge opens on a Solana token launchpad. Start a draft, set the supply and allocations, and plan vesting. Wallet actions are limited to devnet. $VFORG is planned and has not launched. The earlier $PACT token has mainnet mint `C1UFdNPCQwecqTwkDacrSWXzrwBipf6qEJL4Hxznpump`; its records do not describe $VFORG. The original prototype remains in the history at `f4cdd97`.

## Start here

Use Node 24 and npm. No keys or wallet are needed to run the app or scan a token.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run preview
```

Open the local URL printed by Vite. For editing, use `npm run dev`. The first build installs the separate pinned devnet dependencies and creates the browser module and its third-party notices. The portable site works below a repository path such as `/VouchForge/`. A link ending in `?mint=ADDRESS` opens a specific report.

## Workflows

From Launchpad, enter a name and ticker or start with a blank draft. Save in Launch studio. **My drafts** resumes the latest save without replacing it when you start a new token. The ticker preview is decorative. No PACT balance or wallet connection is required to draft. Open **Research** to check any mainnet mint or **$PACT** for the project disclosures. Existing user-configured PactWatch monitors remain active while the app is visible.

| View | Evidence or action | Important boundary |
| --- | --- | --- |
| Overview | Price, capitalization, volume, liquidity, holdings, creator balance, archived swaps and pool candles | Provider times can differ. The launch series is a dated, trade-by-trade record. |
| PactCheck | Authority and extension checks, owners aggregated by address, trading, sources, explorer links, JSON and CSV export | Solana mainnet reads only. Some tokens have no indexed markets or complete holder list. |
| PactScore | Five published criteria, prior mints and wallet records | A withheld score means the evidence needs review. A high count cannot establish safety. |
| PactWatch | Up to 12 wallet/mint pairs, change thresholds, 100 most recent in-app alerts | Samples about once per minute while visible. Changes between polls can be missed. No background notifications. |
| Launch studio | Save drafts, declare allocations, wallet cap, fees, debt, use of proceeds, bond terms, controls and metadata | A devnet test mint issues the full supply to its signer. The sale, distributions and bond are declarations. |
| Creator passport (`?creator=WALLET`) | Rebuilds a wallet's dated promises and recent launches from its own signed devnet transactions. The creator can sign promises and mark them done | "Done" is the creator's own claim. Not a safety score, a new wallet starts empty, and very busy wallets may show partial history |
| Commitments | Append dated self-reports, disputes and linked evidence, export exact record, sign a digest for a devnet mint | A memo proves the signer made a statement. It does not authenticate a project's team or prove delivery. |
| PactLock | Calculate installments, fund a Streamflow V2 devnet stream, look it up by ID and claim from a second wallet | A preview has no funds. Funding is irreversible. Recipients can withdraw vested tokens and the protocol may settle at completion. |

### Review the PACT test case

1. Select **Token report** on Launchpad. Switch between Live report and Launch snapshot. The snapshot ends at Solana slot 487976754 on December 30, 2026 at 23:26:39 UTC. See PactCheck → Ledger for the 19 explorer links. The launch price and market cap are separate listing observations. The USD chart approximates per-swap execution price from rounded dollar values.
2. Compare outside-curve and total supply. The inventory calculation removes only identified Pump.fun bonding curve tokens. A wallet balance change can be a transfer, a swap or another movement. Confirm the transaction before assigning a cause.
3. Review the creator, associated launches, concentration and warnings. Provider flags are third-party claims. Inspect the underlying public evidence before making any attribution or dispute. A new site, a signed plan or a testnet receipt cannot settle an existing mainnet warning.
4. Paste another token or try USDC. Check Sources and retrieval times. An absent field, a zero balance and an unresponsive provider are separate states. The request adapters sometimes retain a recent holder or risk response for up to five minutes during failures. That state is labeled and prevents a score.
5. Save a token, create a wallet watch, and export a report. Save a draft and reload. Test token amount and allocation bounds before connecting a wallet.

## PACT disclosure and treasury review

Open **PactCheck → Disclosures** on the PACT mint. The page separates current provider fields from the dated [evidence](docs/PACT_EVIDENCE.md). It includes a searchable prior-mint list and a public export. This page does not give PACT credit toward a score. Read the [treasury proposal](docs/PACT_TREASURY.md), [provider review request](docs/RUGCHECK_REVIEW.md), [release review](docs/SECURITY_REVIEW.md) and [Phantom rehearsal](docs/PHANTOM_TEST.md) before proposing a release. The public mainnet scanner remains read-only.

## Storage and hosting

The GitHub Pages entry uses Vite and `data-portable`. It calls public read APIs directly and stores workspace data in this browser. Browser CORS policy, privacy settings and rate limits can affect coverage. Clearing site data removes the portable workspace. Export it first. The mobile layout uses the menu for navigation.

The devnet launcher supports optional public token pictures through a Cloudflare Worker and KV. See [picture upload operations](docs/PICTURE_UPLOAD.md) for the image pipeline, public-upload boundary, monitoring and removal steps.

The six PactCheck feeds share some infrastructure. If the largest-account index is unavailable, only addresses are taken from the current RugCheck report. For mints without a list, a recent finalized transaction can provide an explicitly unranked sample. Owners, amounts and mint supply must come from a separate finalized Solana read. The public fallback can return nine token accounts alongside the mint. A partial sample does not qualify for the full ownership check. A count of six feeds is a retrieval status and says nothing about token safety.

The hosted application uses the same React views with server routes for scan, history, wallet evidence and session-bound workspace storage. A browser retry handles some provider outages. The portable tree includes the route implementations, D1 schema and migration for reference. Pages does not host these routes. The hosted runtime requires a trusted identity gateway, D1 binding named DB, Vinext-compatible request handling and the migration in `drizzle/`. Treat identity headers as trusted only when the gateway strips and supplies them. The server uses a per-user row, strict schema limits and a version check on writes. The hosted platform's project configuration is separate from this repository.

Use the latest saved revision when editing from multiple tabs. If a conflict occurs, export unsaved work from Profile before reloading. Never store a wallet recovery phrase, private key or confidential financial records. Public API providers receive the addresses being looked up.

## Devnet engineering

Use a separate test-only Phantom wallet on Solana devnet. Preview the simulation, check the signer, recipients, mint and expected debit, then explicitly approve inside the wallet only when you intend to submit. Recheck saved devnet receipts before retrying. Use the public signature lookup after a browser reset. A signature without the saved approval can only verify transaction status. Keep an exported record in the exact JSON property order used for its SHA-256 digest. See [the transaction module](devkit/README.md) and [the independent PactLock engineering preview](contracts/pactlock/README.md).

The Anchor program is undeployed and unaudited. Its source implements escrow rules for fungible token time locks, vesting and milestone bonds. It is separate from Streamflow and has distinct accrual semantics. It has no effect on existing PACT. This release has no mainnet signing, token sale, fundraising, automatic buyer compensation or public creator identity registry.

## Checks and release

```sh
npm test
npm run build
node --test devkit/test.mjs devkit/*.test.mjs
node --test scripts/verify-release.test.mjs
node scripts/audit-locks.mjs
cd contracts/pactlock
npm ci --ignore-scripts
npm run typecheck
npm test
cargo test --locked -p pact-lock --lib
```

See [public devnet results](docs/DEVNET_EVIDENCE.md) and [release controls and pause procedure](docs/RELEASE_CONTROLS.md). Run `npm --prefix devkit run test:protocol` separately for signed local tests against the pinned devnet executable. Validate the planned release using [the review checklist](RELEASE.md). GitHub Actions runs read-only validation on branch pushes and pull requests. Only the original repository's current main branch can publish the checked dist directory, after both validation jobs succeed. A manual pause run can publish the signing-disabled policy. Pages builds default to paused until the owner opts into devnet. Pushing this review branch does not update Pages.

## Sources

[Solana RPC](https://solana.com/docs/rpc) · [Jupiter](https://dev.jup.ag/) · [DEX Screener](https://docs.dexscreener.com/api/reference) · [GeckoTerminal](https://api.geckoterminal.com/docs/index.html) · [RugCheck](https://api.rugcheck.xyz/swagger/index.html) · [Solscan](https://solscan.io/) · [Pump.fun](https://pump.fun/)

Fonts are distributed with their individual license files under public/type. The devnet build emits its third-party notices. Original brand assets retain their existing ownership.
