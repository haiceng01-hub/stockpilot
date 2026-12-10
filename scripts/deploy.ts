// Deploy StockPilot contracts to Base Sepolia and seed them with live data.
// - Deployer: the Muse farming EVM wallet (key read from the local key file,
//   never printed). Requires a small amount of Base Sepolia ETH for gas.
// - Seeds: factory multipliers + NAV registry come from the live Coinbase
//   Tokenized Stocks API at deploy time (same source the agent quotes).
// - Smoke test: the deployer claims one demo portfolio at the end.
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { fetchAllTokens, findToken } from "../src/api.js";

const root = new URL("..", import.meta.url).pathname;
const RPC = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";

function artifact(name: string) {
  return JSON.parse(fs.readFileSync(path.join(root, "artifacts", `${name}.json`), "utf8"));
}

const keyRaw = fs.readFileSync(path.join(root, "..", "..", "airdrop", "wallet.key"), "utf8").trim();
const account = privateKeyToAccount((keyRaw.startsWith("0x") ? keyRaw : `0x${keyRaw}`) as `0x${string}`);
console.log("deployer:", account.address);

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
const walletClient = createWalletClient({ account, chain: baseSepolia, transport: http(RPC) });

const balance = await publicClient.getBalance({ address: account.address });
console.log("Base Sepolia balance:", balance.toString(), "wei");
if (balance === 0n) {
  console.error("BLOCKED: deployer has 0 Base Sepolia ETH. Fund it from a faucet (e.g. Chainlink / Alchemy / CDP) and re-run `npm run deploy`.");
  process.exit(2);
}

// Live seed data from the Coinbase Tokenized Stocks API.
const tokens = await fetchAllTokens(true);
const seed: Record<string, { multE8: bigint; navE8: bigint; nav: number }> = {};
for (const ticker of ["AAPL", "TSLA", "NVDA"]) {
  const t = findToken(tokens, ticker);
  if (!t) throw new Error(`API token not found: ${ticker}`);
  if (t.nav_price === undefined) throw new Error(`API NAV missing: ${ticker}`);
  seed[ticker] = {
    multE8: BigInt(Math.round(t.multiplier * 1e8)),
    navE8: BigInt(Math.round(t.nav_price * 1e8)),
    nav: t.nav_price,
  };
  console.log(`seed ${ticker}: multiplier=${t.multiplier} nav=$${t.nav_price} (updated ${t.nav_price_updated_at})`);
}

const txHashes: Record<string, string> = {};
async function deploy(name: string, args: any[] = []): Promise<Address> {
  const a = artifact(name);
  const hash = await walletClient.deployContract({ abi: a.abi, bytecode: a.bytecode, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) throw new Error(`deploy ${name} failed`);
  txHashes[name] = hash;
  console.log(`deployed ${name}: ${receipt.contractAddress} (tx ${hash})`);
  return receipt.contractAddress;
}

const factory = await deploy("DemoStockFactory", [seed.AAPL.multE8, seed.TSLA.multE8, seed.NVDA.multE8]);
const factoryArtifact = artifact("DemoStockFactory");
const tokenAddrs: Record<string, Address> = {};
for (const m of ["mAAPL", "mTSLA", "mNVDA", "mUSDC"] as const) {
  tokenAddrs[m] = (await publicClient.readContract({
    address: factory,
    abi: factoryArtifact.abi,
    functionName: m,
  })) as Address;
  console.log(`  ${m}: ${tokenAddrs[m]}`);
}
const vault = await deploy("PortfolioVault", [factory]);
const agentLog = await deploy("AgentLog");

// Settlement float: the vault's ledger swaps need physical inventory behind
// them, otherwise withdrawing a swapped-in token reverts (bug found 2026-12-10).
{
  const hash = await walletClient.writeContract({
    address: factory,
    abi: factoryArtifact.abi,
    functionName: "fundVault",
    args: [vault],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  txHashes["fundVault"] = hash;
  console.log(`fundVault ${vault} (tx ${hash})`);
}

// Seed NAV registry from live API values.
for (const [ticker, mock] of [["AAPL", "mAAPL"], ["TSLA", "mTSLA"], ["NVDA", "mNVDA"]] as const) {
  const hash = await walletClient.writeContract({
    address: factory,
    abi: factoryArtifact.abi,
    functionName: "setNav",
    args: [tokenAddrs[mock], seed[ticker].navE8],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  txHashes[`setNav_${mock}`] = hash;
  console.log(`setNav ${mock} = $${seed[ticker].nav} (tx ${hash})`);
}

// Smoke test: claim one demo portfolio for the deployer.
{
  const hash = await walletClient.writeContract({
    address: factory,
    abi: factoryArtifact.abi,
    functionName: "claimDemoPortfolio",
  });
  await publicClient.waitForTransactionReceipt({ hash });
  txHashes["claimDemoPortfolio"] = hash;
  console.log(`smoke test claimDemoPortfolio ok (tx ${hash})`);
}

const deployments = {
  chainId: 84532,
  factory,
  vault,
  agentLog,
  tokens: tokenAddrs,
  deployer: account.address,
  deployedAt: new Date().toISOString(),
  txHashes,
};
fs.writeFileSync(path.join(root, "deployments.json"), JSON.stringify(deployments, null, 2));
console.log("wrote deployments.json");
console.log(`Basescan: https://sepolia.basescan.org/address/${factory}`);
