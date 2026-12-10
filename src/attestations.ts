// Read the latest AgentLog attestations (on-chain, Base Sepolia) as JSON.
// Usage: npx tsx src/attestations.ts
import { keccak256, toHex } from "viem";
import { loadDeployment, publicClient } from "./chain.js";

const AGENT_LOG_ABI = [
  { type: "function", name: "entryCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "entries", stateMutability: "view", inputs: [{ name: "i", type: "uint256" }], outputs: [
    { name: "user", type: "address" }, { name: "adviceHash", type: "bytes32" },
    { name: "summary", type: "string" }, { name: "timestamp", type: "uint256" },
  ] },
] as const;

const dep = loadDeployment();
const count = Number(await publicClient.readContract({ address: dep.agentLog, abi: AGENT_LOG_ABI, functionName: "entryCount" }));
const start = Math.max(0, count - 5);
const entries = await Promise.all(
  Array.from({ length: count - start }, (_, k) => start + k).map(async (i) => {
    const e = await publicClient.readContract({ address: dep.agentLog, abi: AGENT_LOG_ABI, functionName: "entries", args: [BigInt(i)] });
    return { entryId: i, user: e[0], adviceHash: e[1], summary: e[2], timestamp: Number(e[3]), txHash: null as string | null };
  })
);
// Attach tx hashes from AdviceLogged events (public RPC caps eth_getLogs at 200 blocks — chunk it).
try {
  const receipt = await publicClient.getTransactionReceipt({ hash: dep.txHashes.AgentLog as `0x${string}` });
  const latest = await publicClient.getBlockNumber();
  const topic0 = keccak256(toHex("AdviceLogged(address,uint256,bytes32,string)"));
  let from = receipt.blockNumber;
  while (from <= latest) {
    const to = from + 150n > latest ? latest : from + 150n;
    const logs = await publicClient.getLogs({ address: dep.agentLog, topics: [[topic0]], fromBlock: from, toBlock: to });
    for (const l of logs) {
      // topics: [0]=event sig, [1]=indexed user, [2]=indexed entryId
      const id = Number(BigInt(l.topics[2] as `0x${string}`));
      const entry = entries.find((e) => e.entryId === id);
      if (entry) entry.txHash = l.transactionHash;
    }
    from = to + 1n;
  }
} catch { /* tx hashes are a bonus; entries are the payload */ }
console.log(JSON.stringify({ agentLog: dep.agentLog, count, entries: entries.reverse() }, null, 2));
