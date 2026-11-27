import type { SaveLogPayload } from "./types";

const QUEUE_KEY = "tracker.offline.queue.v1";

type QueuedLog = {
  id: string;
  payload: SaveLogPayload;
  created_at: string;
};

function readQueue(): QueuedLog[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedLog[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedLog[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

export function enqueueLog(payload: SaveLogPayload) {
  const queue = readQueue();
  queue.push({
    id: crypto.randomUUID(),
    payload,
    created_at: new Date().toISOString()
  });
  writeQueue(queue);
}

export function queuedLogCount() {
  return readQueue().length;
}

export async function flushOfflineQueue(save: (payload: SaveLogPayload) => Promise<unknown>) {
  const queue = readQueue();
  if (!queue.length) return { flushed: 0, remaining: 0 };
  const remaining: QueuedLog[] = [];
  let flushed = 0;
  for (const item of queue) {
    try {
      await save(item.payload);
      flushed += 1;
    } catch {
      remaining.push(item);
    }
  }
  writeQueue(remaining);
  return { flushed, remaining: remaining.length };
}
