// StockPilot rebalance — Day 2: propose → confirm → execute + on-chain attestation.
// Flow (testnet simulation only, Base Sepolia, no real assets):
//   npm run agent -- rebalance "AAPL:50 TSLA:30 NVDA:20"   # propose only, no tx
//   npm run agent -- rebalance-confirm                      # execute saved plan
// Execution: deposit wallet balances into PortfolioVault, swap overweight
// stocks -> mUSDC -> underweight stocks at the factory's on-chain NAV registry,
// log the advice hash + summary to AgentLog, then withdraw everything back
// to the wallet. Amounts are priced off on-chain NAV (what the vault uses),
// not the live API, so the executed amounts match the proposal exactly.
// This tool provides information only — not investment advice.
import fs from "node:fs";
import path from "node:path";
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  toHex,
  formatUnits,
  parseUnits,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { getPortfolio, loadDeployment, publicClient, RPC_URL, type Portfolio } from "./chain.js";

const root = new URL("..", import.meta.url).pathname;
const PROPOSAL_FILE = path.join(root, ".cache", "proposal.json");
const STOCK_SYMBOLS = ["mAAPL", "mTSLA", "mNVDA"] as const;
type StockSymbol = (typeof STOCK_SYMBOLS)[number];

const FACTORY_ABI = [
  { type: "function", name: "navPrice", stateMutability: "view", inputs: [{ name: "token", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

const VAULT_ABI = [
  { type: "function", name: "balances", stateMutability: "view", inputs: [{ name: "u", type: "address" }, { name: "t", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "deposit", stateMutability: "nonpayable", inputs: [{ name: "token", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] },
  { type: "function", name: "withdraw", stateMutability: "nonpayable", inputs: [{ name: "token", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] },
  { type: "function", name: "executeSwap", stateMutability: "nonpayable", inputs: [{ name: "fromToken", type: "address" }, { name: "toToken", type: "address" }, { name: "amountIn", type: "uint256" }], outputs: [{ type: "uint256" }] },
] as const;

const ERC20_ABI = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;

const AGENT_LOG_ABI = [
  { type: "function", name: "logAdvice", stateMutability: "nonpayable", inputs: [{ name: "user", type: "address" }, { name: "adviceHash", type: "bytes32" }, { name: "summary", type: "string" }], outputs: [{ type: "uint256" }] },
] as const;

export interface RebalanceLeg {
  from: string; // mTSLA
  to: string; // mUSDC
  amountInTokens: number;
  amountInWei: string;
  usdValue: number;
}

export interface RebalanceProposal {
  targets: Record<StockSymbol, number>; // target weight % of the stock sleeve
  totalStockValueUsd: number;
  currentWeights: Record<string, number>;
  legs: RebalanceLeg[];
  summary: string;
  adviceHash: `0x${string}`;
  createdAt: string;
}

function fmt(n: number, digits = 2): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function parseTargets(arg: string): Record<StockSymbol, number> {
  const out = {} as Record<StockSymbol, number>;
  if (arg.includes("/")) {
    // "50/30/20" style, in AAPL/TSLA/NVDA order.
    const vals = arg.split("/").map((v) => Number(v.trim()));
    if (vals.length !== 3 || vals.some((v) => Number.isNaN(v))) throw new Error(`Bad targets "${arg}" — use "AAPL:50 TSLA:30 NVDA:20" or "50/30/20".`);
    (["mAAPL", "mTSLA", "mNVDA"] as const).forEach((s, i) => (out[s] = vals[i]));
  } else {
    const parts = arg.split(/[,\s]+/).filter(Boolean);
    for (const p of parts) {
      const m = p.match(/^([A-Za-z]+):(\d+(\.\d+)?)$/);
      if (!m) throw new Error(`Bad target "${p}" — use "AAPL:50 TSLA:30 NVDA:20" or "50/30/20".`);
      const sym = ("m" + m[1].toUpperCase()) as StockSymbol;
      if (!STOCK_SYMBOLS.includes(sym)) throw new Error(`Unknown stock "${m[1]}" — only AAPL, TSLA, NVDA.`);
      out[sym] = Number(m[2]);
    }
  }
  for (const s of STOCK_SYMBOLS) if (out[s] === undefined) throw new Error(`Missing target for ${s.replace("m", "")}.`);
  const sum = STOCK_SYMBOLS.reduce((a, s) => a + out[s], 0);
  if (Math.abs(sum - 100) > 0.001) throw new Error(`Targets must sum to 100, got ${sum}.`);
  return out;
}

async function onChainNavs(dep: ReturnType<typeof loadDeployment>): Promise<Record<string, number>> {
  const navs: Record<string, number> = {};
  for (const s of STOCK_SYMBOLS) {
    const navE8 = await publicClient.readContract({ address: dep.factory, abi: FACTORY_ABI, functionName: "navPrice", args: [dep.tokens[s]] });
    navs[s] = Number(navE8) / 1e8;
    if (navs[s] <= 0) throw new Error(`On-chain NAV unset for ${s} — deploy script seeds it from the live API.`);
  }
  navs["mUSDC"] = 1;
  return navs;
}

export async function buildProposal(targets: Record<StockSymbol, number>): Promise<RebalanceProposal> {
  const dep = loadDeployment();
  const p: Portfolio = await getPortfolio(dep.deployer);
  const stocks = p.rows.filter((r) => STOCK_SYMBOLS.includes(r.symbol as StockSymbol));
  if (stocks.some((r) => r.valueUsd === null)) throw new Error("Live NAV missing for a stock — cannot price the rebalance.");
  const total = stocks.reduce((s, r) => s + (r.valueUsd ?? 0), 0);
  if (total <= 0) throw new Error("Stock sleeve is empty — claim a demo portfolio first.");
  const navs = await onChainNavs(dep);
  const legs: RebalanceLeg[] = [];
  const currentWeights: Record<string, number> = {};
  // Sells first (overweight -> mUSDC), then buys (mUSDC -> underweight).
  const sells: RebalanceLeg[] = [];
  const buys: RebalanceLeg[] = [];
  for (const r of stocks) {
    const sym = r.symbol as StockSymbol;
    const targetUsd = (total * targets[sym]) / 100;
    const deltaUsd = targetUsd - (r.valueUsd ?? 0);
    currentWeights[sym] = ((r.valueUsd ?? 0) / total) * 100;
    if (Math.abs(deltaUsd) < 0.01) continue; // dust — leave as is
    if (deltaUsd < 0) {
      const amount = -deltaUsd / navs[sym];
      sells.push({ from: sym, to: "mUSDC", amountInTokens: amount, amountInWei: parseUnits(amount.toFixed(6), 18).toString(), usdValue: -deltaUsd });
    } else {
      buys.push({ from: "mUSDC", to: sym, amountInTokens: deltaUsd, amountInWei: parseUnits(deltaUsd.toFixed(6), 18).toString(), usdValue: deltaUsd });
    }
  }
  legs.push(...sells, ...buys);
  const summary = `Rebalance to ${STOCK_SYMBOLS.map((s) => `${s.replace("m", "")} ${targets[s]}%`).join(" / ")} on $${fmt(total)} stock sleeve; ${legs.length} swap(s), $${fmt(legs.reduce((a, l) => a + l.usdValue, 0) / 2)} moved.`;
  const adviceHash = keccak256(toHex(JSON.stringify({ targets, total: total.toFixed(2), legs: legs.map((l) => [l.from, l.to, l.amountInWei]) })));
  return { targets, totalStockValueUsd: total, currentWeights, legs, summary, adviceHash, createdAt: new Date().toISOString() };
}

export async function cmdRebalancePropose(arg: string) {
  const json = arg.includes("--json");
  const targets = parseTargets(arg.replace(/--json/g, "").trim());
  const proposal = await buildProposal(targets);
  fs.mkdirSync(path.dirname(PROPOSAL_FILE), { recursive: true });
  fs.writeFileSync(PROPOSAL_FILE, JSON.stringify(proposal, null, 2));
  if (json) {
    console.log(JSON.stringify(proposal, null, 2));
    return;
  }
  console.log("Rebalance proposal (no transaction sent):");
  console.log(`  Stock sleeve: $${fmt(proposal.totalStockValueUsd)} at live NAVs`);
  for (const s of STOCK_SYMBOLS) {
    console.log(`  ${s}: now ${fmt(proposal.currentWeights[s], 1)}% -> target ${proposal.targets[s]}%`);
  }
  if (proposal.legs.length === 0) {
    console.log("  Already at target (within $0.01) — nothing to do.");
    return;
  }
  for (const leg of proposal.legs) {
    console.log(`  ${leg.from} -> ${leg.to}: ${fmt(leg.amountInTokens, 4)} tokens ($${fmt(leg.usdValue)})`);
  }
  console.log(`  Advice hash: ${proposal.adviceHash}`);
  console.log(`  Saved to .cache/proposal.json — run \`npm run agent -- rebalance-confirm\` to execute it on Base Sepolia.`);
  console.log("Not investment advice. Demo tokens on Base Sepolia have no real-world value.");
}

function loadWalletClient() {
  const keyRaw = fs.readFileSync(path.join(root, "..", "..", "airdrop", "wallet.key"), "utf8").trim();
  const account = privateKeyToAccount((keyRaw.startsWith("0x") ? keyRaw : `0x${keyRaw}`) as `0x${string}`);
  return { account, walletClient: createWalletClient({ account, chain: baseSepolia, transport: http(RPC_URL) }) };
}

async function sendTx(walletClient: any, label: string, tx: any) {
  const hash = await walletClient.writeContract(tx);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`  ${label}: ${hash} (block ${receipt.blockNumber})`);
  return hash;
}

export async function cmdRebalanceConfirm() {
  if (!fs.existsSync(PROPOSAL_FILE)) throw new Error("No saved proposal — run `rebalance \"AAPL:50 TSLA:30 NVDA:20\"` first.");
  const saved = JSON.parse(fs.readFileSync(PROPOSAL_FILE, "utf8")) as RebalanceProposal;
  // Recompute from the same targets so the executed amounts reflect current NAVs.
  const proposal = await buildProposal(saved.targets);
  if (proposal.legs.length === 0) {
    console.log("Portfolio is already at target — nothing to execute.");
    return;
  }
  const dep = loadDeployment();
  const { account, walletClient } = loadWalletClient();
  console.log(`Executing rebalance as ${account.address} (Base Sepolia, testnet only):`);
  console.log(`  ${proposal.summary}`);
  const tokens = ["mAAPL", "mTSLA", "mNVDA", "mUSDC"] as const;
  // 1. Deposit wallet balances into the vault.
  for (const sym of tokens) {
    const bal = await publicClient.readContract({ address: dep.tokens[sym], abi: ERC20_ABI, functionName: "balanceOf", args: [account.address] });
    if (bal === 0n) continue;
    await sendTx(walletClient, `approve ${sym} ${formatUnits(bal, 18)}`, { address: dep.tokens[sym], abi: ERC20_ABI, functionName: "approve", args: [dep.vault, bal], account });
    await sendTx(walletClient, `deposit ${sym} ${formatUnits(bal, 18)}`, { address: dep.vault, abi: VAULT_ABI, functionName: "deposit", args: [dep.tokens[sym], bal], account });
  }
  // 2. Swaps: sells first, then buys (all inside the vault, at on-chain NAV).
  for (const leg of proposal.legs) {
    await sendTx(walletClient, `swap ${leg.from} -> ${leg.to} ${fmt(leg.amountInTokens, 4)}`, {
      address: dep.vault,
      abi: VAULT_ABI,
      functionName: "executeSwap",
      args: [dep.tokens[leg.from as keyof typeof dep.tokens], dep.tokens[leg.to as keyof typeof dep.tokens], BigInt(leg.amountInWei)],
      account,
    });
  }
  // 3. Attest the advice on-chain.
  await sendTx(walletClient, `logAdvice ${proposal.adviceHash.slice(0, 18)}…`, {
    address: dep.agentLog,
    abi: AGENT_LOG_ABI,
    functionName: "logAdvice",
    args: [account.address, proposal.adviceHash, proposal.summary],
    account,
  });
  // 4. Withdraw everything back to the wallet.
  for (const sym of tokens) {
    const bal = await publicClient.readContract({ address: dep.vault, abi: VAULT_ABI, functionName: "balances", args: [account.address, dep.tokens[sym]] });
    if (bal === 0n) continue;
    await sendTx(walletClient, `withdraw ${sym} ${formatUnits(bal, 18)}`, { address: dep.vault, abi: VAULT_ABI, functionName: "withdraw", args: [dep.tokens[sym], bal], account });
  }
  console.log("Done. Post-rebalance portfolio:");
  const after = await getPortfolio(account.address);
  for (const r of after.rows) {
    if (r.symbol === "mUSDC") continue;
    console.log(`  ${r.symbol}: ${fmt(r.weightPct ?? 0, 1)}% (target ${proposal.targets[r.symbol as StockSymbol]}%) — $${fmt(r.valueUsd ?? 0)}`);
  }
  console.log(`Basescan vault: https://sepolia.basescan.org/address/${dep.vault}`);
  console.log(`Basescan agent log: https://sepolia.basescan.org/address/${dep.agentLog}`);
  fs.rmSync(PROPOSAL_FILE, { force: true });
}
