// Compile contracts/*.sol with solc-js into artifacts/<Name>.json (abi + bytecode).
import fs from "node:fs";
import path from "node:path";
import solc from "solc";

const root = new URL("..", import.meta.url).pathname;
const contractsDir = path.join(root, "contracts");
const artifactsDir = path.join(root, "artifacts");
fs.mkdirSync(artifactsDir, { recursive: true });

const files = fs.readdirSync(contractsDir).filter((f) => f.endsWith(".sol"));
const sources = {};
for (const f of files) sources[f] = { content: fs.readFileSync(path.join(contractsDir, f), "utf8") };

const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (output.errors || []).filter((e) => e.severity === "error");
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage);
  process.exit(1);
}
for (const [file, contracts] of Object.entries(output.contracts)) {
  for (const [name, c] of Object.entries(contracts)) {
    fs.writeFileSync(
      path.join(artifactsDir, `${name}.json`),
      JSON.stringify({ contractName: name, source: file, abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }, null, 2)
    );
    console.log("compiled", name, "bytecode bytes:", c.evm.bytecode.object.length / 2);
  }
}
console.log("solc version:", solc.version());
