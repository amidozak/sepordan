type OutboxItem = {
  id: string;
  kind: "report" | "review" | "material";
  path: string;
  body: unknown;
  createdAt: string;
};

const KEY = "sepordan.outbox";

export function loadOutbox(): OutboxItem[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

export function enqueueOutbox(item: Omit<OutboxItem, "createdAt">) {
  const list = loadOutbox();
  if (list.some((x) => x.id === item.id)) return;
  list.push({ ...item, createdAt: new Date().toISOString() });
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function removeOutbox(id: string) {
  localStorage.setItem(
    KEY,
    JSON.stringify(loadOutbox().filter((x) => x.id !== id)),
  );
}

export async function flushOutbox() {
  if (!navigator.onLine) return { sent: 0, remaining: loadOutbox().length };
  let sent = 0;
  for (const item of loadOutbox()) {
    try {
      const res = await fetch(item.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.body),
      });
      if (res.ok || res.status === 409) {
        removeOutbox(item.id);
        sent += 1;
      }
    } catch {
      break;
    }
  }
  return { sent, remaining: loadOutbox().length };
}
