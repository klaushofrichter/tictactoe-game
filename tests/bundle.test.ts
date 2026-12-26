// Checks the repository as the Game Table console and tables see it: rules for players, assets, bundle limits,
// manifest validation, SDK import name, and round-trip packing/unpacking/loading.
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { packRepoTarball } from "../.games-service/apps/cloud/src/game-repos.ts";
import { BUNDLE_LIMITS, decodeBundle, safeBundlePath } from "../.games-service/packages/protocol/src/bundle.ts";
import { loadGames } from "../.games-service/apps/table-host/src/games.ts";
import { githubTarball } from "../.games-service/tests/tar.ts";
import { renderRules } from "../.games-service/apps/table-host/public/shared/markdown.js";
import { GAMES_DIR, ROOT, manifestSchema } from "./harness.ts";

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function repoFiles() {
  const files: Record<string, Buffer> = {};
  for (const p of await walk(GAMES_DIR)) files[relative(ROOT, p)] = await readFile(p);
  return files;
}

describe("rules for players (how-to-play.md)", () => {
  it("renders with matching title, valid images, and every manifest setting label", async () => {
    const md = await readFile(join(GAMES_DIR, "tictactoe", "how-to-play.md"), "utf8");
    const m = JSON.parse(await readFile(join(GAMES_DIR, "tictactoe", "manifest.json"), "utf8"));
    const { title, html } = renderRules(md, "/games/tictactoe/");
    expect(title).toBe(m.name);
    expect(html).not.toMatch(/!\[/);
    const imgs = [...html.matchAll(/<img src="\/games\/[^/]+\/([^"]+)"/g)].map((x) => x[1]);
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    for (const src of imgs) await stat(join(GAMES_DIR, "tictactoe", src));
    for (const s of m.settings) expect(md, s.label).toContain(s.label);
  });

  it("starts with an In short section of 2 to 5 bullets within 90 words", async () => {
    const md = await readFile(join(GAMES_DIR, "tictactoe", "how-to-play.md"), "utf8");
    const sections = md.split(/^## /m);
    expect(sections[1]?.startsWith("In short\n")).toBe(true);
    const bullets = sections[1].split("\n").filter((l) => l.startsWith("- ")).length;
    expect(bullets).toBeGreaterThanOrEqual(2);
    expect(bullets).toBeLessThanOrEqual(5);
    expect(sections[1].split(/\s+/).length).toBeLessThanOrEqual(90);
  });

  it("ships safe, well-formed SVG illustrations", async () => {
    for (const p of (await walk(GAMES_DIR)).filter((f) => f.endsWith(".svg"))) {
      const svg = await readFile(p, "utf8");
      expect(svg, p).toMatch(/^\s*<svg[\s>]/);
      expect(svg, p).toMatch(/<\/svg>\s*$/);
      for (const bad of [/<script/i, /<foreignObject/i, /\son\w+=/i, /href="(?!#)/i, /<image/i]) {
        expect(svg, `${p} ${bad}`).not.toMatch(bad);
      }
      expect(svg.length, p).toBeLessThan(40_000);
    }
  });
});

describe("as a Game Table bundle", () => {
  it("stays within bundle path and size limits", async () => {
    const files = await repoFiles();
    let total = 0;
    for (const [p, data] of Object.entries(files)) {
      expect(safeBundlePath(p), p).toBe(true);
      expect(data.length, p).toBeLessThanOrEqual(BUNDLE_LIMITS.fileBytes);
      total += data.length;
    }
    expect(total).toBeLessThanOrEqual(BUNDLE_LIMITS.totalBytes);
    expect(Object.keys(files).length).toBeLessThanOrEqual(BUNDLE_LIMITS.files);
  });

  it("validates manifest and imports the SDK as @game-table/sdk", async () => {
    const m = manifestSchema.parse(JSON.parse(await readFile(join(GAMES_DIR, "tictactoe", "manifest.json"), "utf8")));
    expect(m.id).toBe("tictactoe");
    for (const f of ["rules.ts", "board.js", "board.css", "deck.js", "deck.css", "how-to-play.md"]) {
      await stat(join(GAMES_DIR, "tictactoe", f));
    }
    const rules = await readFile(join(GAMES_DIR, "tictactoe", "rules.ts"), "utf8");
    expect(rules).not.toMatch(/from\s+["'](\.\.\/)+(packages|apps|\.games-service)/);
    expect(rules).toMatch(/from\s+["']@game-table\/sdk["']/);
  });

  it("packs, unpacks, and loads on a table host cleanly", async () => {
    const tar = githubTarball("klaushofrichter/tictactoe-game", "abc1234", await repoFiles());
    const packed = packRepoTarball(tar, "klaushofrichter/tictactoe-game", "main");
    expect(packed.games.map((g) => g.id)).toEqual(["tictactoe"]);

    const b = decodeBundle(packed.payload, packed.hash);
    const dir = await mkdtemp(join(tmpdir(), "ttt-bundle-"));
    try {
      for (const [p, data] of Object.entries(b.files)) {
        await mkdir(dirname(join(dir, p)), { recursive: true });
        await writeFile(join(dir, p), data);
      }
      await writeFile(join(dir, "package.json"), '{"type":"module"}');
      const games = await loadGames(join(dir, "games"), { repo: "klaushofrichter/tictactoe-game@main", commit: "abc1234", hash: packed.hash });
      expect([...games.keys()]).toEqual(["tictactoe"]);
      expect(typeof games.get("tictactoe")!.def.setup).toBe("function");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
