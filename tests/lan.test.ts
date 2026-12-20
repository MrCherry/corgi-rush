import { expect, test } from "bun:test";
import { selectAddress } from "../scripts/lan";

const adapters = {
  utun1: [{ address: "10.1.1.2", internal: false }],
  docker0: [{ address: "172.17.0.1", internal: false }],
  en0: [
    { address: "fe80::1", internal: false },
    { address: "192.168.1.42", internal: false },
  ],
};

test("chooses a private LAN address over tunnel and container addresses", () => {
  expect(selectAddress(adapters)).toBe("192.168.1.42");
  expect(selectAddress(adapters, "10.1.1.2")).toBe("10.1.1.2");
});

test("refuses a public address, loopback and an unassigned override", () => {
  expect(
    selectAddress({
      eth0: [
        { address: "203.0.113.1", internal: false },
        { address: "127.0.0.1", internal: true },
      ],
    }),
  ).toBeUndefined();
  expect(selectAddress(adapters, "0.0.0.0")).toBeUndefined();
});

test("serves the game and lobby on the same printed address", async () => {
  const child = Bun.spawn([process.execPath, "run", "lan"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0" },
    stdout: "pipe",
    stderr: "inherit",
  });
  try {
    const decoder = new TextDecoder();
    let output = "";
    for await (const chunk of child.stdout) {
      output += decoder.decode(chunk);
      const url = output.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
      if (!url) continue;
      expect(await (await fetch(url)).text()).toContain("Corgi Rush");
      const socket = new WebSocket(url.replace("http:", "ws:") + "lobby");
      await new Promise((resolve, reject) => {
        socket.onopen = resolve;
        socket.onerror = reject;
      });
      socket.close();
      return;
    }
    throw Error("No LAN address printed");
  } finally {
    child.kill();
    await child.exited;
  }
}, 15000);
