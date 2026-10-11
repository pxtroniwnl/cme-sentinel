import { encodePositions, type MainToWorker, type TleItem, type WorkerToMain } from "./propagator";

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

let items: TleItem[] = [];

ctx.onmessage = (event) => {
  const data = event.data as MainToWorker;
  if (data.type === "tles") {
    items = data.items;
    return;
  }
  const buffer = encodePositions(items, data.atMs);
  const message: WorkerToMain = { type: "positions", buffer };
  ctx.postMessage(message, [buffer]);
};
