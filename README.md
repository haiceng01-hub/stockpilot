# StockPilot — an AI portfolio copilot for tokenized stocks on Base

**Base Stocks Maxxing Builder Quest · Track: Agentic Stock Finance**

StockPilot lets you ask questions about a tokenized-stock portfolio in plain
language, values it with **live data from the official Coinbase Tokenized
Stocks API** (real NAV reference prices and share multipliers), generates
rebalance proposals, and — only after you confirm — executes them as a
simulation on **Base Sepolia** and writes an on-chain attestation of every
piece of advice it gives.

> ⚠️ **Demo / not investment advice.** The on-chain tokens in this repo are
> testnet mocks (`mAAPL`, `mTSLA`, `mNVDA`, `mUSDC`). They confer **no rights**
> in any real security — no ownership, no voting rights, no dividends — and
> have no real-world value. Nothing here is affiliated with or endorsed by
> Coinbase, Base, Apple, Tesla or NVIDIA. StockPilot never offers real
> trading; execution is a testnet simulation at NAV prices.

## What works today (Day 1)

| Piece | Status |
|---|---|
| Coinbase Tokenized Stocks API client (full registry, paginated, cached) | ✅ live — 478 tokens |
| `quote <TICKER>` — real NAV / multiplier / ISIN / mainnet contract | ✅ live |
| `ask "<question>"` — rule-based NL router over live data | ✅ live |
| Contracts: `DemoToken`, `DemoStockFactory`, `PortfolioVault`, `AgentLog` | ✅ written + compiled (solc 0.8.26) |
| Deploy script (seeds factory multipliers + NAV registry from the live API, claims a demo portfolio as smoke test) | ✅ run — see deployment record below |
| On-chain deployment to Base Sepolia | ✅ deployed 2026-12-09 |
| `portfolio` reader (wallet + vault balances × on-chain multiplier × live NAV) | ✅ live — reads the claimed on-chain portfolio, valued at live NAVs |
| Rebalance propose → confirm → execute + AgentLog attestation | ✅ closed loop verified on-chain 2026-12-10 (see deployment record): `rebalance "AAPL:50 TSLA:30 NVDA:20"` → deposit → 3 swaps at on-chain NAV → advice hash logged → **all 4 withdraws back to the wallet**; stock sleeve landed exactly on target (50.0% / 30.0% / 20.0%) |
| Web frontend (single-page chat) | ✅ live — `web/index.html` + `web/server.mjs` (`http://127.0.0.1:8787`): real ask/propose/confirm against the agent CLI, portfolio table from live NAVs, on-chain attestations panel |
| Demo video (2–3 min, real screen run) | ✅ `app/demo/stockpilot-demo.mp4` — 1:52, 1.38 MB, English subtitles burned in (`stockpilot-demo.srt` alongside) |

### Live-data proof (captured 2026-12-09, real API responses)

```
$ npm run agent -- quote TSLA
Tesla Inc. (TSLAc)
  Base mainnet contract : 0xb2000000000000000000001e800a7f5189430cD0
  ISIN                  : US88160R1014
  Multiplier            : 1 share(s) per token
  NAV (Chainlink ref.)  : $361.82  (updated 2026-12-08T23:24:53Z)

$ npm run agent -- quote AAPL
Apple Inc. (AAPLc)  ·  NAV $352.89  ·  multiplier 1.0005003893019802

$ npm run agent -- quote NVDA
NVIDIA Corporation (NVDAc)  ·  NAV $130.09  ·  multiplier 1.0005379395763694
```

## Architecture

```
Coinbase Tokenized Stocks API (live NAV + multiplier, Base mainnet registry)
        │  (real data in)
        ▼
StockPilot agent (TypeScript + viem)
  tools: getQuote · getPortfolio · proposeRebalance · executeRebalance · logAdvice
        │  (advice → hash + summary attested on-chain)
        ▼
Base Sepolia contracts
  DemoStockFactory  issues mAAPL/mTSLA/mNVDA/mUSDC, holds the NAV registry,
                    claimDemoPortfolio() gives anyone one demo portfolio
  PortfolioVault    internal ledger; confirmed swaps execute at NAV,
                    backed by a factory-funded settlement float so
                    swapped-in balances can actually be withdrawn
  AgentLog          append-only attestation of every advice payload
```

- **Real data in**: quotes and valuations always come from the live Coinbase
  API — never hard-coded. The factory's on-chain NAV registry is seeded from
  the same API at deploy time and can be refreshed from it.
- **Simulated execution**: `PortfolioVault.executeSwap` converts at NAV
  (`amountOut = amountIn · navIn / navOut`). No real DEX, no real assets —
  by design, so the product never offers trading to anyone.
- **Auditable agent**: every proposal/drift-check is written to `AgentLog`
  with the hash of the full advice payload, so anyone can verify on
  Basescan what the agent advised and when.

## Contracts (Base Sepolia, chainId 84532)

| Contract | Address | Basescan |
|---|---|---|
| DemoStockFactory | `0x40ec49ecbb7887b22d838beba6ec6d4b66e27328` | [link](https://sepolia.basescan.org/address/0x40ec49ecbb7887b22d838beba6ec6d4b66e27328) |
| PortfolioVault | `0x9c6db20dd218f6b65c186ce41e9ed3f66e2d2511` | [link](https://sepolia.basescan.org/address/0x9c6db20dd218f6b65c186ce41e9ed3f66e2d2511) |
| AgentLog | `0x827101d0d714df34f7477f3ecaf2250950a5622a` | [link](https://sepolia.basescan.org/address/0x827101d0d714df34f7477f3ecaf2250950a5622a) |
| mAAPL | `0x4282fcC0591F30Af258BE7f28485177af269b025` | [link](https://sepolia.basescan.org/address/0x4282fcC0591F30Af258BE7f28485177af269b025) |
| mTSLA | `0x918A37466b54C789Cf6D7b30DEa7bafC1Ce681b2` | [link](https://sepolia.basescan.org/address/0x918A37466b54C789Cf6D7b30DEa7bafC1Ce681b2) |
| mNVDA | `0x9A9FE5ECc1067A3679b94888644D7851E48b5b0b` | [link](https://sepolia.basescan.org/address/0x9A9FE5ECc1067A3679b94888644D7851E48b5b0b) |
| mUSDC | `0xC879d4EAA37BFc367002e0E49021D2dC76E14762` | [link](https://sepolia.basescan.org/address/0xC879d4EAA37BFc367002e0E49021D2dC76E14762) |

Deployer: `0x0282668a5219d731e70E4FBc52C116C710675180`

**Deployment record (2026-12-10, current):** the first deployment
(2026-12-09) exposed a withdraw breakage — `executeSwap` is ledger-only
but `withdraw` pays out physical tokens, so after a swap the vault owed
more mAAPL/mTSLA than it held and the first `withdraw(mAAPL)` reverted
with `"balance"`. Fix: `DemoStockFactory.fundVault()` seeds each vault
with a settlement float (100,000 of each stock + 1,000,000 mUSDC from
factory inventory) at deploy time; the vault contract itself is unchanged.
All contracts were redeployed and the loop re-run end-to-end (see below).
The old contracts are abandoned; the old vault's stuck ledger balances are
worthless testnet mocks, nothing of value was lost.

- Contract deployments (Base Sepolia):
  DemoStockFactory [`0xfc98acd6…`](https://sepolia.basescan.org/tx/0xfc98acd6d8fb11f1d3093785d80dcc5440671d5af64539894cedeabffe1fdfca) ·
  PortfolioVault [`0xcd83d402…`](https://sepolia.basescan.org/tx/0xcd83d402d8001d15877c08010698b066d97e7efe59c9719d13653d6cdf8e3ce1) ·
  AgentLog [`0x36f2d766…`](https://sepolia.basescan.org/tx/0x36f2d7665dc1c2fd5dce1f5080d168b9a915c6823eecde44d37afbe6b14ceaa1)
- `fundVault` [`0x791097b6…`](https://sepolia.basescan.org/tx/0x791097b600af0fa7e07a7191ccbdce31ce6b6f69ff3cc451a07fac9eda4e3727) — vault physically holds 100,000 of each stock + 1,000,000 mUSDC.
- NAV seeding (live API values at deploy time):
  mAAPL $349.11 · mTSLA $349.60 · mNVDA $132.22
  (txs `0x22e1dc5b…`, `0x7579ce14…`, `0x99dc9e82…`).
- Smoke test: `claimDemoPortfolio` succeeded
  ([tx](https://sepolia.basescan.org/tx/0x8bf8319aa713ae06062bd59e385a6700da7fbad24c49372305ea86caed956a78));
  fresh portfolio $8,537.13 at live NAVs (AAPL 40.9% / TSLA 16.4% /
  NVDA 31.0% / USDC 11.7% of total value).
- **Closed-loop rebalance (2026-12-10 03:23 UTC), targets AAPL 50 / TSLA 30 / NVDA 20:**
  proposal hash
  [`0x882d654e…`](https://sepolia.basescan.org/tx/0x7fd82f9382bccdc27b9055ecb19c5fff1644b1a47dc1e136af550e03db7b8032)
  (advice hash `0x882d654e9903401538a74adfd8327e4f2197440445f9bba2ccd151fa3323609f`,
  logged as AgentLog entry #0);
  deposits (4 txs), swaps mNVDA→mUSDC
  [`0xd7e35d21…`](https://sepolia.basescan.org/tx/0xd7e35d21f847f2dacf16a2f361cec539ddf8f5416239fa0e68fb65247d05b7ee),
  mUSDC→mAAPL
  [`0x3d7d6482…`](https://sepolia.basescan.org/tx/0x3d7d64828c7e7c8bf5ce348ad4937e78b3d1f3b0d52d0e687b4efa6f9c823ce8),
  mUSDC→mTSLA
  [`0xe117a721…`](https://sepolia.basescan.org/tx/0xe117a72180253740c8d8b5d38dfe1b0b45d3c09b6638976a954bcb3b13143fc8);
  **all four withdraws succeeded** —
  mAAPL 10.79
  [`0x279741cc…`](https://sepolia.basescan.org/tx/0x279741cc83e86ce523b8fae888a40529f327ffc8824f39500ba85613248de719),
  mTSLA 6.47
  [`0x09098879…`](https://sepolia.basescan.org/tx/0x09098879df99b2e10c9e65c429004549d2f974680e173c091d628ef1fc7f5cdf),
  mNVDA 11.39
  [`0xe11205da…`](https://sepolia.basescan.org/tx/0xe11205da08ab3c1292f07741715c642711dc05c14834819ac05e4f5a291637a1),
  mUSDC 1,000.00
  [`0x5675f75e…`](https://sepolia.basescan.org/tx/0x5675f75ef9be836fd28bffa97d52803f1b6891a3b8dc9436e64b6be657ab8be6).
  Vault ledger is 0 for every token afterwards; stock sleeve landed exactly
  on target — **AAPL 50.0% / TSLA 30.0% / NVDA 20.0%**; total value
  $8,536.65 (the $0.48 move vs. pre-loop is live-NAV drift between the two
  reads, swaps are value-neutral at on-chain NAV).

- **Further loops (same contracts, 2026-12-10):** the loop was re-run twice more
  while building the frontend/demo video, each attested in AgentLog —
  entry **#1** 60/25/15
  ([tx](https://sepolia.basescan.org/tx/0x457f731a30364e355aa86f8e41b1379db17d381c0f1e539c01dba918f8a8df72),
  advice hash `0xb11a7544…`, $753.29 moved);
  entry **#2** 50/30/20
  ([tx](https://sepolia.basescan.org/tx/0x300f93224cfa745cc06140d7d605906772e4bfa1e5d4f30d717adb06b3205bde),
  advice hash `0x25919c44…`, $753.95 moved);
  entry **#3** 60/25/15, the loop shown in the demo video
  ([tx](https://sepolia.basescan.org/tx/0x7ddb22b82ccf2dd7d6985b91f3b87e1eebaa5fc7a55a2916fb191e602a389715),
  advice hash `0x1a44436c…`, $753.96 moved).
  Current state after entry #3: stock sleeve **AAPL 60.0% / TSLA 25.0% /
  NVDA 15.0%**, total value $8,536.83; vault ledger 0 for every token after
  each loop. These are real product demo runs, not wash activity — each loop
  is a genuine propose → confirm → execute cycle with a new advice hash.

**Earlier deployment record (2026-12-09, superseded):** every official faucet was gated from
this build environment (Alchemy captcha/eligibility, QuickNode headless
wallet-connect, Chainlink's ≥1 mainnet LINK requirement, CDP account), so
the deployer was funded by bridging its own Ethereum Sepolia ETH through
the canonical Base bridge instead:

- L1 → L2 bridge: `depositETH` on the L1StandardBridge
  `0xfd0Bf71F60660E2f608ed56e1659C450eB113120` (address per
  [Base docs](https://docs.base.org/chain/base-contracts)), 0.04 ETH,
  tx [`0x36070efaad32c64871bd443a841be9dd1feaf60181109533ade1493552074b1e`](https://sepolia.etherscan.io/tx/0x36070efaad32c64871bd443a841be9dd1feaf60181109533ade1493552074b1e);
  0.04 ETH credited on Base Sepolia minutes later.
- Contract deployments (Base Sepolia):
  DemoStockFactory [`0x609d82c1…`](https://sepolia.basescan.org/tx/0x609d82c1ccc9eb2ae354d24499934783328e1f129d96d5fef392a9e9b15e7cfb) ·
  PortfolioVault [`0x221f972b…`](https://sepolia.basescan.org/tx/0x221f972b2e384c774fbe6eaf70fc69e852e647a0ab476738dd692a84df2a10cc) ·
  AgentLog [`0x1d037aaa…`](https://sepolia.basescan.org/tx/0x1d037aaabb70591bf25e94a6f08fd579cdc54d6ddb109b09e3f30fe57d1d01d9)
- NAV seeding (live API values at deploy time):
  mAAPL $352.89 · mTSLA $361.82 · mNVDA $130.09
  (txs `0x6d0efa5f…`, `0x05c8fd6d…`, `0xf679bbef…`).
- Smoke test: `claimDemoPortfolio` succeeded
  ([tx](https://sepolia.basescan.org/tx/0x7fdf62da5427a9441a158ac3732e220b5579d9f485458164f7325a04684e2c7a))
  and `npm run agent -- portfolio` read the claimed portfolio back from
  chain, valued at live NAVs (total demo value $8,581.24 at deploy time).

## Demo video

`app/demo/stockpilot-demo.mp4` — **1:52, 1.38 MB, 1280×720, H.264, English subtitles
burned in** (source captions: `app/demo/stockpilot-demo.srt`). One continuous real
screen run, no staged data:

1. CLI: `ask "what is my portfolio worth?"` → live answer ($8,536.65 at live NAVs).
2. CLI: `rebalance "AAPL:60 TSLA:25 NVDA:15"` → proposal (3 swaps, $753.96 moved,
   advice hash `0x1a44436c…`).
3. Web chat: same ask, same proposal, then **Confirm & execute** — deposits, 3 swaps
   at on-chain NAV, AgentLog attestation, all 4 withdraws.
4. On-chain attestations panel: AgentLog entry **#3**
   ([tx](https://sepolia.basescan.org/tx/0x7ddb22b82ccf2dd7d6985b91f3b87e1eebaa5fc7a55a2916fb191e602a389715)),
   alongside entries #0–#2 from the earlier verified loops.
5. Portfolio after: stock sleeve **AAPL 60.0% / TSLA 25.0% / NVDA 15.0%** — exactly
   on target.

Note: the video's Basescan segment is the frontend's own attestations panel, not a
Basescan page — this build environment cannot load sepolia.basescan.org (403 from
the egress proxy). Every attestation links out to its Basescan tx page, which opens
fine from a normal browser.

## Web frontend

```bash
node web/server.mjs            # → http://127.0.0.1:8787
```

- `web/index.html` — single page, no build step, no fake data: every number comes
  from the live Coinbase API + Base Sepolia contracts via `web/server.mjs`, which
  proxies to the real agent CLI (`src/agent.ts`, `src/attestations.ts`).
- Chat: ask in plain language (suggestion chips included) · Portfolio: live table
  (token / shares / NAV / value / weight) for any address · Rebalance: set targets →
  proposal (current → target, legs, advice hash) → Confirm & execute (real testnet
  txs, Basescan-linked log) → portfolio + attestations auto-refresh.
- Attestations: latest AgentLog entries read on-chain (`entries()` + `AdviceLogged`
  events), each with summary, advice hash and tx link.
- A public demo URL needs a host for the Node server (`server.mjs`); the static page
  alone cannot reach the local API. GitHub Pages can host the page, but the live
  endpoints need a small server host (e.g. Render/Fly) — not wired up yet.

## Run it

```bash
npm install
npm run compile                    # solc-js → artifacts/
npm run agent -- quote AAPL        # live quote, no deployment needed
npm run deploy                     # needs Base Sepolia ETH on the deployer
npm run agent -- portfolio         # on-chain portfolio valued at live NAVs
npm run agent -- ask "what is my portfolio worth?"
```

## How legitimate on-chain activity ("traction") is produced

No wash activity, ever (contest rules §13 disqualify manipulated metrics).
Activity comes only from real product use, and the methodology is public:

1. Anyone can `claimDemoPortfolio()` — one bundle per address.
2. Every agent proposal is attested in `AgentLog`.
3. Confirmed rebalances execute real `PortfolioVault` swaps.
4. A daily drift check re-reads portfolios and logs new advice.
5. The demo frontend lets judges claim, ask, and rebalance themselves.

## Built during the contest period

Everything in this repo — contracts, agent, API client, deploy pipeline —
was written during the contest window (from 2026-12-09). The only pre-existing
components are open-source libraries (viem, solc) and the public Coinbase
Tokenized Stocks API.
