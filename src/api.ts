// Coinbase Tokenized Stocks API client — live, public, no key required.
// Docs/source: https://api.coinbase.com/v1/tokenized-stocks
// Returns the real on-chain (Base mainnet) tokenized-stock registry: contract
// address, share multiplier, ISIN and Chainlink NAV reference price per token.
import fs from "node:fs";
import path from "node:path";

export interface TokenizedStock {
  contract_address: string;
  symbol: string; // e.g. "AAPLc"
  name: string; // e.g. "Apple Inc."
  decimals: number;
  multiplier: number; // shares per token (float)
  isin?: string;
  total_supply?: number;
  nav_price?: number; // USD NAV reference (Chainlink), when published
  nav_price_updated_at?: string;
}

const API = "https://api.coinbase.com/v1/tokenized-stocks";
const CACHE = path.join(new URL("..", import.meta.url).pathname, ".cache", "tokens.json");
const CACHE_TTL_MS = 10 * 60 * 1000;

async function fetchPage(pageToken?: string): Promise<{ tokens: TokenizedStock[]; next?: string }> {
  const url = pageToken ? `${API}?page_token=${encodeURIComponent(pageToken)}` : API;
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Coinbase API HTTP ${res.status}`);
  const json: any = await res.json();
  return { tokens: json.tokens || [], next: json.next_page_token || undefined };
}

export async function fetchAllTokens(fresh = false): Promise<TokenizedStock[]> {
  if (!fresh && fs.existsSync(CACHE)) {
    const cached = JSON.parse(fs.readFileSync(CACHE, "utf8"));
    if (Date.now() - cached.at < CACHE_TTL_MS) return cached.tokens;
  }
  const all: TokenizedStock[] = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;
  for (let page = 0; page < 12; page++) {
    const { tokens, next } = await fetchPage(pageToken);
    for (const t of tokens) {
      if (!seen.has(t.contract_address)) {
        seen.add(t.contract_address);
        all.push(t);
      }
    }
    if (!next || next === pageToken) break;
    pageToken = next;
  }
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify({ at: Date.now(), tokens: all }, null, 2));
  return all;
}

/// Resolve a user ticker ("AAPL", "aapl", "mAAPL") or company name to a token.
export function findToken(tokens: TokenizedStock[], query: string): TokenizedStock | undefined {
  const q = query.toUpperCase().replace(/^M(?=[A-Z])/, ""); // mAAPL -> AAPL
  return (
    tokens.find((t) => t.symbol.toUpperCase() === `${q}C`) ||
    tokens.find((t) => t.symbol.toUpperCase() === q) ||
    tokens.find((t) => t.name.toUpperCase().includes(q))
  );
}
