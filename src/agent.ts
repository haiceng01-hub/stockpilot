// StockPilot agent CLI — Day 1: live quotes + on-chain portfolio reads.
// Usage:
//   npm run agent -- quote AAPL
//   npm run agent -- portfolio [0xAddress]
//   npm run agent -- ask "what is my portfolio worth?"
//   npm run agent -- ask "how much NVDA do I hold?"
// Data: Coinbase Tokenized Stocks API (live) + Base Sepolia contracts.
// This tool provides information only — not investment advice.
import { isAddress, type Address } from "viem";
import { fetchAllTokens, findToken } from "./api.js";
import { getPortfolio } from "./chain.js";
import { cmdRebalanceConfirm, cmdRebalancePropose } from "./rebalance.js";

const DISCLAIMER = "Not investment advice. Demo tokens on Base Sepolia have no real-world value.";

function fmt(n: number, digits = 2): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

async function cmdQuote(ticker: string) {
  const tokens = await fetchAllTokens();
  const t = findToken(tokens, ticker);
  if (!t) {
    console.log(`No tokenized stock found for "${ticker}" in the live Coinbase registry (${tokens.length} tokens scanned).`);
    return;
  }
  console.log(`${t.name} (${t.symbol})`);
  console.log(`  Base mainnet contract : ${t.contract_address}`);
  console.log(`  ISIN                  : ${t.isin ?? "n/a"}`);
  console.log(`  Multiplier            : ${t.multiplier} share(s) per token`);
  console.log(`  Decimals              : ${t.decimals}`);
  if (t.nav_price !== undefined) {
    console.log(`  NAV (Chainlink ref.)  : $${fmt(t.nav_price)}  (updated ${t.nav_price_updated_at ?? "n/a"})`);
  } else {
    console.log(`  NAV                   : not published for this token right now`);
  }
  console.log(`  Source: Coinbase Tokenized Stocks API (live, ${tokens.length} tokens). ${DISCLAIMER}`);
}

async function cmdPortfolio(addrArg?: string) {
  const json = rest.includes("--json");
  const address = (addrArg && addrArg !== "--json" ? addrArg : process.env.DEMO_USER || "0x0282668a5219d731e70E4FBc52C116C710675180") as Address;
  if (!isAddress(address)) throw new Error(`Invalid address: ${address}`);
  const p = await getPortfolio(address);
  if (json) {
    console.log(JSON.stringify(p, null, 2));
    return;
  }
  console.log(`Demo portfolio for ${p.address} (Base Sepolia)`);
  console.log("─".repeat(96));
  console.log(
    "Token".padEnd(8) + "Balance".padStart(12) + "Shares".padStart(12) + "NAV (USD)".padStart(13) + "Value (USD)".padStart(14) + "Weight".padStart(9)
  );
  for (const r of p.rows) {
    console.log(
      r.symbol.padEnd(8) +
        fmt(r.tokenBalance).padStart(12) +
        fmt(r.shareEquivalents).padStart(12) +
        (r.nav === null ? "n/a" : fmt(r.nav)).padStart(13) +
        (r.valueUsd === null ? "n/a" : fmt(r.valueUsd)).padStart(14) +
        (r.weightPct === null ? "n/a" : fmt(r.weightPct, 1) + "%").padStart(9)
    );
    console.log(`         wallet ${fmt(r.walletBalance)} · vault ${fmt(r.vaultBalance)} · = ${r.name} (${r.realSymbol}), multiplier ${r.multiplier}`);
  }
  console.log("─".repeat(96));
  console.log(`Total value: ${p.totalValueUsd === null ? "n/a (NAV missing)" : "$" + fmt(p.totalValueUsd)}`);
  console.log(`Valuation uses live NAVs from the Coinbase Tokenized Stocks API (${p.apiTokens} tokens). ${DISCLAIMER}`);
}

/// Tiny rule-based NL router (LLM tool loop lands on Day 2; this already answers
/// the demo questions deterministically from live data).
async function cmdAsk(question: string) {
  const q = question.toLowerCase();
  const tokens = await fetchAllTokens();
  const tickerMatch = q.match(/\b(aapl|tsla|nvda|goog|msft|amzn|meta|amd|nflx|coin|mstr)\b/i);
  if ((q.includes("price") || q.includes("nav") || q.includes("quote") || q.includes("trading")) && tickerMatch) {
    return cmdQuote(tickerMatch[1]);
  }
  // portfolio questions
  const p = await getPortfolio((process.env.DEMO_USER || "0x0282668a5219d731e70E4FBc52C116C710675180") as Address);
  if (q.includes("worth") || q.includes("total") || q.includes("value")) {
    console.log(`Your demo portfolio is worth ${p.totalValueUsd === null ? "n/a" : "$" + fmt(p.totalValueUsd)} at live Coinbase NAVs.`);
    for (const r of p.rows) console.log(`  ${r.symbol}: ${fmt(r.shareEquivalents)} shares ≈ ${r.valueUsd === null ? "n/a" : "$" + fmt(r.valueUsd)} (${r.weightPct === null ? "n/a" : fmt(r.weightPct, 1) + "%"})`);
    console.log(DISCLAIMER);
    return;
  }
  if (tickerMatch) {
    const row = p.rows.find((r) => r.symbol.toUpperCase() === "M" + tickerMatch[1].toUpperCase());
    if (row) {
      console.log(
        `You hold ${fmt(row.tokenBalance)} ${row.symbol} = ${fmt(row.shareEquivalents)} share equivalents of ${row.name}, ` +
          `worth ${row.valueUsd === null ? "n/a" : "$" + fmt(row.valueUsd)} (${row.weightPct === null ? "n/a" : fmt(row.weightPct, 1) + "%"} of the portfolio) at NAV $${row.nav === null ? "n/a" : fmt(row.nav)}.`
      );
      console.log(DISCLAIMER);
      return;
    }
  }
  console.log('I can answer: "what is my portfolio worth?", "how much NVDA do I hold?", "what is the price of AAPL?". Try `quote <TICKER>` or `portfolio`.');
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (cmd === "quote") await cmdQuote(rest[0] || "");
  else if (cmd === "portfolio") await cmdPortfolio(rest[0]);
  else if (cmd === "ask") await cmdAsk(rest.join(" "));
  else if (cmd === "rebalance") await cmdRebalancePropose(rest.join(" "));
  else if (cmd === "rebalance-confirm") await cmdRebalanceConfirm();
  else {
    console.log("StockPilot agent — commands: quote <TICKER> | portfolio [address] | ask \"<question>\" | rebalance \"AAPL:50 TSLA:30 NVDA:20\" | rebalance-confirm");
  }
} catch (e: any) {
  console.error("ERROR:", e?.message || e);
  process.exit(1);
}
