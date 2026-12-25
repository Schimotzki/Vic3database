import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SITE_MANIFESTS,
  getSiteFaviconAssets,
  getSiteManifest,
  syncDocumentFavicons,
} from "../site-manifest";
// @ts-expect-error ESM server helper outside web/tsconfig
import { createMetaServerHandler } from "../../../../server/meta-server.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../../..", import.meta.url));

class FakeLinkElement {
  private attrs = new Map<string, string>();
  parentNode: FakeHeadElement | null = null;
  constructor(initial?: Record<string, string>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        this.attrs.set(k, v);
      }
    }
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  remove(): void {
    this.parentNode?.removeChild(this);
  }
}

class FakeHeadElement {
  children: FakeLinkElement[] = [];
  appendChild(node: FakeLinkElement): FakeLinkElement {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }
  removeChild(node: FakeLinkElement): void {
    const idx = this.children.indexOf(node);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      node.parentNode = null;
    }
  }
  replaceChild(nextNode: FakeLinkElement, oldNode: FakeLinkElement): FakeLinkElement {
    const idx = this.children.indexOf(oldNode);
    if (idx >= 0) {
      oldNode.parentNode = null;
      nextNode.parentNode = this;
      this.children[idx] = nextNode;
    } else {
      this.appendChild(nextNode);
    }
    return oldNode;
  }
  querySelectorAll(selector: string): FakeLinkElement[] {
    if (selector === 'link[rel~="icon"], link[rel="apple-touch-icon"]') {
      return this.children.filter((el) => {
        const rel = (el.getAttribute("rel") || "").toLowerCase();
        return rel.split(/\s+/).includes("icon") || rel === "apple-touch-icon";
      });
    }
    return [];
  }
}

function createFakeDoc(initialLinks: Array<Record<string, string>>): { doc: Document; head: FakeHeadElement } {
  const head = new FakeHeadElement();
  for (const attrs of initialLinks) {
    head.appendChild(new FakeLinkElement(attrs));
  }
  const doc = {
    head,
    createElement: (tag: string) => {
      if (tag !== "link") throw new Error(`Unexpected tag: ${tag}`);
      return new FakeLinkElement();
    },
  } as unknown as Document;
  return { doc, head };
}

function invokeHandler(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
  urlPath: string,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    const req = { method: "GET", url: urlPath, headers: { host: "vic3database.org" } } as unknown as http.IncomingMessage;
    let status = 200;
    const res = {
      writeHead(code: number) {
        status = code;
      },
      end(chunk?: Buffer | string) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8"));
        resolve({ status, body: Buffer.concat(chunks).toString("utf8") });
      },
    } as unknown as http.ServerResponse;
    handler(req, res);
  });
}

describe("site favicon resolution and runtime sync", () => {
  it("resolves distinct brand favicon assets for all five sites and verifies files exist on disk", () => {
    const seen32 = new Set<string>();
    for (const manifest of SITE_MANIFESTS) {
      const assets = getSiteFaviconAssets(manifest);
      expect(assets.favicon16).toBe(`${manifest.basePath}assets/brand/favicon-16.png`);
      expect(assets.favicon32).toBe(`${manifest.basePath}assets/brand/favicon-32.png`);
      expect(assets.appleTouchIcon).toBe(`${manifest.basePath}assets/brand/apple-touch-icon.png`);
      seen32.add(assets.favicon32);

      for (const relUrl of [assets.favicon16, assets.favicon32, assets.appleTouchIcon]) {
        const diskPath = path.join(REPO_ROOT, "site", relUrl.replace(/^\/+/, ""));
        expect(fs.existsSync(diskPath), `Missing favicon file on disk: ${diskPath}`).toBe(true);
      }
    }
    expect(seen32.size).toBe(SITE_MANIFESTS.length);
  });

  it("replaces link nodes when switching sites and stays idempotent when site does not change", () => {
    const { doc, head } = createFakeDoc([
      { rel: "shortcut icon", href: "/favicon.ico" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/assets/brand/favicon-16.png" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/assets/brand/favicon-32.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/assets/brand/apple-touch-icon.png" },
    ]);

    const vc = getSiteManifest("victorian-century");
    const origNodes = [...head.children];
    syncDocumentFavicons(vc, doc);

    expect(head.children).toHaveLength(3);
    expect(head.children.map((el) => el.getAttribute("href"))).toEqual([
      "/vc/assets/brand/favicon-16.png",
      "/vc/assets/brand/favicon-32.png",
      "/vc/assets/brand/apple-touch-icon.png",
    ]);
    // Nodes were replaced so browsers immediately refresh the tab icon
    expect(head.children[0]).not.toBe(origNodes[1]);

    // Calling again for the same site must be a no-op (preserve node identity)
    const afterVcNodes = [...head.children];
    syncDocumentFavicons(vc, doc);
    expect(head.children).toEqual(afterVcNodes);

    // Switching to ERWR, RA, TR-RR, and back to Vanilla updates all three hrefs each time
    for (const id of ["real-world-resources", "realism-ai", "tr-rr-compat", "vic3"] as const) {
      const m = getSiteManifest(id);
      syncDocumentFavicons(m, doc);
      expect(head.children.map((el) => el.getAttribute("href"))).toEqual([
        `${m.basePath}assets/brand/favicon-16.png`,
        `${m.basePath}assets/brand/favicon-32.png`,
        `${m.basePath}assets/brand/apple-touch-icon.png`,
      ]);
    }
  });

  it("handles mixed-case rel/sizes consistently and preserves same-path ?v= cache tokens", () => {
    const { doc, head } = createFakeDoc([
      { rel: "ICON", type: "image/png", sizes: "16X16", href: "/vc/assets/brand/favicon-16.png?v=site-2.0.001" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/vc/assets/brand/favicon-32.png?v=site-2.0.001" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/vc/assets/brand/apple-touch-icon.png?v=site-2.0.001" },
    ]);

    const vc = getSiteManifest("victorian-century");
    const origNodes = [...head.children];
    syncDocumentFavicons(vc, doc);

    expect(head.children).toHaveLength(3);
    expect(head.children).toEqual(origNodes);
    expect(head.children[0].getAttribute("href")).toBe("/vc/assets/brand/favicon-16.png?v=site-2.0.001");
  });

  it("rewrites subsite favicons and inserts missing data-site in meta-server SSR regardless of attribute order", async () => {
    const { handler, stop } = createMetaServerHandler({ siteDir: path.join(REPO_ROOT, "site") });
    try {
      const cases = [
        { path: "/zh/", theme: "vanilla", prefix: "/" },
        { path: "/zh/vc/", theme: "vc", prefix: "/vc/" },
        { path: "/en/ra/", theme: "ra", prefix: "/ra/" },
        { path: "/ja/explorable-real-world-resources/", theme: "erwr", prefix: "/explorable-real-world-resources/" },
        { path: "/zh/tr-rr-compat/", theme: "trrr", prefix: "/tr-rr-compat/" },
      ];
      for (const c of cases) {
        const res = await invokeHandler(handler, c.path);
        expect(res.status).toBe(200);
        expect(res.body).toContain(`data-site="${c.theme}"`);
        expect(res.body).toContain(`href="${c.prefix}assets/brand/favicon-16.png"`);
        expect(res.body).toContain(`href="${c.prefix}assets/brand/favicon-32.png"`);
        expect(res.body).toContain(`href="${c.prefix}assets/brand/apple-touch-icon.png"`);
      }
    } finally {
      stop();
    }

    // Synthetic template with missing data-site and href-before-rel attribute order
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-meta-fav-"));
    try {
      fs.mkdirSync(path.join(tmpDir, "vc"), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, "vc", "index.html"),
        '<!doctype html><html lang="zh-Hans"><head><meta name="viewport" content="width=device-width"><link href="/assets/brand/favicon-32.png?v=site-2.0.001" rel="icon" sizes="32x32" /></head><body></body></html>',
        "utf8",
      );
      const { handler: tmpHandler, stop: tmpStop } = createMetaServerHandler({ siteDir: tmpDir });
      try {
        const res = await invokeHandler(tmpHandler, "/zh/vc/");
        expect(res.status).toBe(200);
        expect(res.body).toContain('data-site="vc"');
        expect(res.body).toContain('href="/vc/assets/brand/favicon-32.png?v=site-2.0.001"');
      } finally {
        tmpStop();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
