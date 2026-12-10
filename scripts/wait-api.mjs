import net from "node:net";

const host = process.env.API_HOST || "127.0.0.1";
const port = Number(process.env.API_PORT || 8787);
const deadline = Date.now() + Number(process.env.WAIT_API_MS || 30000);

function canConnect() {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
  });
}

while (Date.now() < deadline) {
  if (await canConnect()) {
    console.log(`API ready on ${host}:${port}`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 250));
}

console.error(`Timed out waiting for API on ${host}:${port}`);
process.exit(1);
