// On-chain demo portfolio reader (Base Sepolia) + valuation with live API NAVs.
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http, formatUnits, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import { fetchAllTokens, findToken, type TokenizedStock } from "./api.js";

export interface Deployment {
  chainId: number;
  factory: Address;
  vault: Address;
  agentLog: Address;
  tokens: Record<string, Address>; // mAAPL -> address
  deployer: Address;
  deployedAt: string;
  txHashes: Record<string, string>;
}

const root = new URL("..", import.meta.url).pathname;
const DEPLOYMENTS = path.join(root, "deployments.json");
export const RPC_URL = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";

export function loadDeployment(): Deployment {
  if (!fs.existsSync(DEPLOYMENTS)) {
    throw new Error("deployments.json not found — contracts are not deployed yet (run: npm run deploy)");
  }
  return JSON.parse(fs.readFileSync(DEPLOYMENTS, "utf8"));
}

export const publicClient = createPublicClient({ chain: baseSepolia, transport: http(RPC_URL) });

const ERC20_ABI = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "multiplier", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;

const VAULT_ABI = [
  { type: "function", name: "balances", stateMutability: "view", inputs: [{ name: "u", type: "address" }, { name: "t", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

export interface PortfolioRow {
  symbol: string; // mAAPL
  realSymbol: string; // AAPLc
  name: string;
  tokenBalance: number; // whole tokens (wallet + vault)
  walletBalance: number;
  vaultBalance: number;
  multiplier: number; // shares per token (on-chain mock value)
  shareEquivalents: number;
  nav: number | null; // live USD NAV from Coinbase API
  navUpdatedAt: string | null;
  valueUsd: number | null;
  weightPct: number | null;
}

export interface Portfolio {
  address: Address;
  rows: PortfolioRow[];
  totalValueUsd: number | null;
  apiTokens: number; // how many tokens the live API returned (provenance)
}

export async function getPortfolio(address: Address): Promise<Portfolio> {
  const dep = loadDeployment();
  const apiTokens = await fetchAllTokens();
  const rows: PortfolioRow[] = [];
  for (const [mockSymbol, tokenAddr] of Object.entries(dep.tokens)) {
    const [walletBal, vaultBal, multE8] = await Promise.all([
      publicClient.readContract({ address: tokenAddr, abi: ERC20_ABI, functionName: "balanceOf", args: [address] }),
      publicClient.readContract({ address: dep.vault, abi: VAULT_ABI, functionName: "balances", args: [address, tokenAddr] }),
      publicClient.readContract({ address: tokenAddr, abi: ERC20_ABI, functionName: "multiplier" }),
    ]);
    const wallet = Number(formatUnits(walletBal, 18));
    const vault = Number(formatUnits(vaultBal, 18));
    const total = wallet + vault;
    const apiTok: TokenizedStock | undefined = findToken(apiTokens, mockSymbol);
    const nav = mockSymbol === "mUSDC" ? 1 : apiTok?.nav_price ?? null;
    const multiplier = Number(multE8) / 1e8;
    const shares = total * multiplier;
    rows.push({
      symbol: mockSymbol,
      realSymbol: mockSymbol === "mUSDC" ? "USDC" : apiTok?.symbol ?? "?",
      name: mockSymbol === "mUSDC" ? "Mock USD Coin (Demo)" : apiTok?.name ?? mockSymbol,
      tokenBalance: total,
      walletBalance: wallet,
      vaultBalance: vault,
      multiplier,
      shareEquivalents: shares,
      nav,
      navUpdatedAt: apiTok?.nav_price_updated_at ?? null,
      valueUsd: nav === null ? null : shares * nav,
      weightPct: null,
    });
  }
  const totalValue = rows.every((r) => r.valueUsd !== null)
    ? rows.reduce((s, r) => s + (r.valueUsd ?? 0), 0)
    : null;
  if (totalValue && totalValue > 0) {
    for (const r of rows) r.weightPct = ((r.valueUsd ?? 0) / totalValue) * 100;
  }
  return { address, rows, totalValueUsd: totalValue, apiTokens: apiTokens.length };
}
