/**
 * Render an animated page to numbered PNG frames in one headless Chrome:
 * fonts load once, then each frame sets the time in the URL hash and calls
 * the page's `window.__render()`. (A Chrome per frame raced the web fonts.)
 */

interface DevtoolsReply {
  id: number;
  result?: { data?: string; result?: { value?: unknown } };
}

export async function renderFrames(options: {
  url: string;
  outDir: string;
  frames: number;
  fps: number;
  width: number;
  height: number;
  transparent?: boolean;
}): Promise<void> {
  const {
    url,
    outDir,
    frames,
    fps,
    width,
    height,
    transparent = false,
  } = options;
  const port = 9333 + Math.floor(Math.random() * 2000);
  const chrome = Bun.spawn(
    [
      process.env.CHROME_BIN ?? "google-chrome",
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      `--window-size=${width},${height}`,
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  try {
    let endpoint = "";
    for (let attempt = 0; attempt < 75 && !endpoint; attempt++) {
      await Bun.sleep(200);
      try {
        const targets = (await (
          await fetch(`http://127.0.0.1:${port}/json`)
        ).json()) as {
          type: string;
          webSocketDebuggerUrl: string;
        }[];
        endpoint =
          targets.find(target => target.type === "page")
            ?.webSocketDebuggerUrl ?? "";
      } catch {
        // Chrome is still starting.
      }
    }
    if (!endpoint) throw new Error("Chrome did not open a debugging port");
    const socket = new WebSocket(endpoint);
    await new Promise(resolve =>
      socket.addEventListener("open", resolve, { once: true }),
    );
    let next = 0;
    const waiting = new Map<number, (reply: DevtoolsReply) => void>();
    socket.addEventListener("message", event => {
      const reply = JSON.parse(String(event.data)) as DevtoolsReply;
      waiting.get(reply.id)?.(reply);
      waiting.delete(reply.id);
    });
    const send = (method: string, params: object = {}) =>
      new Promise<DevtoolsReply>(resolve => {
        const id = ++next;
        waiting.set(id, resolve);
        socket.send(JSON.stringify({ id, method, params }));
      });
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    if (transparent) {
      await send("Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
    }
    await send("Page.enable");
    await send("Page.navigate", { url: `${url}#0` });
    await Bun.sleep(1500);
    await send("Runtime.evaluate", {
      expression: "document.fonts.ready.then(() => true)",
      awaitPromise: true,
    });
    for (let frame = 0; frame < frames; frame++) {
      await send("Runtime.evaluate", {
        expression: `history.replaceState(null, "", "#${(frame / fps).toFixed(4)}"); window.__render();`,
      });
      const shot = await send("Page.captureScreenshot", { format: "png" });
      const data = shot.result?.data;
      if (!data) throw new Error(`no screenshot for frame ${frame}`);
      await Bun.write(
        `${outDir}/${String(frame).padStart(5, "0")}.png`,
        Buffer.from(data, "base64"),
      );
    }
    socket.close();
  } finally {
    chrome.kill();
  }
}
