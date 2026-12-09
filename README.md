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
| Deploy script (seeds factory multipliers + NAV registry from the live API, claims a demo portfolio as smoke test) | ✅ ready, one command |
| On-chain deployment to Base Sepolia | ⏳ blocked on testnet gas — see below |
| `portfolio` reader (wallet + vault balances × on-chain multiplier × live NAV) | ✅ code complete, activates with deployment |
| Rebalance propose → confirm → execute + AgentLog attestation | Day 2 |
| Web frontend (single-page chat) | Day 2–3 |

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
| DemoStockFactory | ⏳ pending deployment | — |
| PortfolioVault | ⏳ pending deployment | — |
| AgentLog | ⏳ pending deployment | — |
| mAAPL / mTSLA / mNVDA / mUSDC | ⏳ pending deployment | — |

Deployer: `0x0282668a5219d731e70E4FBc52C116C710675180`

**Deployment blocker (2026-12-09):** the deployer holds 0 Base Sepolia ETH
and every official faucet is gated from this build environment —
Alchemy (captcha + mainnet-balance eligibility), QuickNode (wallet-connect
flow does not complete headlessly; dashboard requires login), Chainlink
(native drip requires ≥ 1 LINK on Ethereum mainnet; balance is 0), CDP
(requires a Coinbase account). The moment the deployer is funded,
`npm run deploy` completes the deployment, seeds NAVs from the live API,
claims the smoke-test portfolio and writes `deployments.json` + this table.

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
