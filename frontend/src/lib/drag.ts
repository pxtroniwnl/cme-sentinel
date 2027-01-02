import table from "./dragTable.json";

export const QUIET_KP = table.quiet_kp;

function locate(nodes: number[], value: number): [number, number] {
  const v = Math.min(Math.max(value, nodes[0]), nodes[nodes.length - 1]);
  let i = 0;
  while (i < nodes.length - 2 && v > nodes[i + 1]) i++;
  return [i, (v - nodes[i]) / (nodes[i + 1] - nodes[i])];
}

export function dragFactor(kp: number, altKm: number): number {
  const [k, fk] = locate(table.kp, kp);
  const [h, fh] = locate(table.alt_km, altKm);
  const log = (i: number, j: number) => Math.log(table.ratio[i][j]);
  const low = log(k, h) * (1 - fh) + log(k, h + 1) * fh;
  const high = log(k + 1, h) * (1 - fh) + log(k + 1, h + 1) * fh;
  return Math.exp(low * (1 - fk) + high * fk);
}
