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
| Rebalance propose → confirm → execute + AgentLog attestation | ✅ code done 2026-12-10 (`src/rebalance.ts`: `rebalance "AAPL:50 TSLA:30 NVDA:20"` proposes, `rebalance-confirm` deposits → swaps at on-chain NAV → logs advice hash → withdraws) — **on-chain run still pending**: the prep environment blocks RPC POSTs, so run propose → confirm → verify weights from the normal workspace and record the tx hashes here |
| Web frontend (single-page chat) | Day 2–3 — still to build |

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
  PortfolioVault    internal ledger; confirmed swaps execute at NAV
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
| DemoStockFactory | `0xd683aef8a1e480dd4d693dd5455b1e056a9a6d5c` | [link](https://sepolia.basescan.org/address/0xd683aef8a1e480dd4d693dd5455b1e056a9a6d5c) |
| PortfolioVault | `0x574ca60b166e93288ac52a74bdfd77ec958a892e` | [link](https://sepolia.basescan.org/address/0x574ca60b166e93288ac52a74bdfd77ec958a892e) |
| AgentLog | `0xc47b5e92bb434517ee457445633a993d4d978c8f` | [link](https://sepolia.basescan.org/address/0xc47b5e92bb434517ee457445633a993d4d978c8f) |
| mAAPL | `0xEf77e6998a85231121B41886af8D803089b085AB` | [link](https://sepolia.basescan.org/address/0xEf77e6998a85231121B41886af8D803089b085AB) |
| mTSLA | `0x16DcCa8ee43763D66F514b531FF1d377A0C8DC3b` | [link](https://sepolia.basescan.org/address/0x16DcCa8ee43763D66F514b531FF1d377A0C8DC3b) |
| mNVDA | `0x152C77997F1dd04805Ab552cef03Fa496e78A675` | [link](https://sepolia.basescan.org/address/0x152C77997F1dd04805Ab552cef03Fa496e78A675) |
| mUSDC | `0xbC0bc9183f6F276C646145e81505C986d8BD8325` | [link](https://sepolia.basescan.org/address/0xbC0bc9183f6F276C646145e81505C986d8BD8325) |

Deployer: `0x0282668a5219d731e70E4FBc52C116C710675180`

**Deployment record (2026-12-09):** every official faucet was gated from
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
