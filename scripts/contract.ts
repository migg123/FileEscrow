import fs from "node:fs";
import solc from "solc";
import { Contract, ContractFactory, type Signer } from "ethers";

export async function deployEscrow(owner: Signer, verifier: string) {
  const source = fs.readFileSync(
    new URL("../contracts/FileEscrow.sol", import.meta.url),
    "utf8",
  );
  const input = {
    language: "Solidity",
    sources: { "FileEscrow.sol": { content: source } },
    settings: {
      evmVersion: "shanghai",
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = output.errors?.filter(
    (e: { severity: string }) => e.severity === "error",
  );
  if (errors?.length) throw new Error(JSON.stringify(errors));
  const { abi, evm } = output.contracts["FileEscrow.sol"].FileEscrow;
  const deployed = await new ContractFactory(
    abi,
    evm.bytecode.object,
    owner,
  ).deploy(verifier);
  await deployed.waitForDeployment();
  return {
    abi,
    contract: new Contract(await deployed.getAddress(), abi, owner),
  };
}
