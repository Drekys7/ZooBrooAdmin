/**
 * Fills or changes a zoo's draft with a content pack (src/application/content-pack.ts).
 *
 *   npm run zoo -- export <out.json>  --zoo <zooId>
 *   npm run zoo -- plan   <pack.json> --zoo <zooId>     check the pack and show the changes, writes nothing
 *   npm run zoo -- apply  <pack.json> --zoo <zooId>     upload the files and save the draft (one revision)
 *
 * Options:  --target emulators (default) | hosting (.env.hosting, zoobros-dev) | <path of an .env file>
 *           --project <map id>   when the zoo has several maps (default: the newest)
 * Sign-in:  ZOOBROO_EMAIL and ZOOBROO_PASSWORD (an account with editor rights for the zoo).
 *
 * Only the draft changes; publishing stays a step in the editor. An editor window that has the zoo
 * open at the same time is asked to reload on its next save.
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import {
  applyContentPack,
  ContentPackSchema,
  contentPackFiles,
  describeContentPackChanges,
  DraftConflictError,
  exportContentPack,
  type ContentPack,
} from "../src/application";
import { createSessionServices } from "../src/infrastructure/composition-root";
import { imageInfo } from "../src/infrastructure/image-size";
import { createEmptyProject, type Asset, type MapProject } from "../src/domain";

type Options = { command: string; file: string; zoo: string; target: string; project?: string };

const MIME_BY_EXTENSION: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" };

function parseArguments(argv: string[]): Options {
  const [command, file, ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let index = 0; index < rest.length; index += 2) {
    const name = rest[index]?.replace(/^--/, "");
    if (!name || rest[index + 1] === undefined) throw new Error(`Unvollständige Option: ${rest[index]}`);
    flags[name] = rest[index + 1]!;
  }
  if (!command || !["export", "plan", "apply"].includes(command) || !file || !flags.zoo) {
    throw new Error("Aufruf: npm run zoo -- <export|plan|apply> <datei.json> --zoo <zooId> [--target emulators|hosting|<.env-Datei>] [--project <id>]");
  }
  return { command, file: resolve(file), zoo: flags.zoo, target: flags.target ?? "emulators", project: flags.project };
}

async function environment(target: string): Promise<Record<string, string>> {
  if (target === "emulators") return { VITE_BACKEND: "firebase", VITE_FIREBASE_EMULATORS: "true" };
  const path = target === "hosting" ? ".env.hosting" : target;
  const values: Record<string, string> = {};
  for (const line of (await readFile(path, "utf8")).split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]!] = match[2]!.replace(/^["']|["']$/g, "");
  }
  return values;
}

async function readPack(path: string): Promise<ContentPack> {
  const result = ContentPackSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!result.success) {
    throw new Error(`Paket ungültig:\n${result.error.issues.map((issue) => `  ${issue.path.join(".") || "(Paket)"}: ${issue.message}`).join("\n")}`);
  }
  return result.data;
}

type LocalFile = { ref: string; path: string; bytes: Uint8Array; mimeType: string; width: number | null; height: number | null };

async function readFiles(pack: ContentPack, packPath: string): Promise<Map<string, LocalFile & { kind: Asset["kind"] }>> {
  const files = new Map<string, LocalFile & { kind: Asset["kind"] }>();
  for (const { ref, kind } of contentPackFiles(pack)) {
    const path = resolve(dirname(packPath), ref);
    const bytes = new Uint8Array(await readFile(path).catch(() => { throw new Error(`Datei nicht gefunden: ${ref} (${path})`); }));
    const info = imageInfo(bytes);
    const mimeType = info?.mimeType ?? MIME_BY_EXTENSION[extname(path).toLowerCase()];
    if (!mimeType) throw new Error(`Unbekanntes Bildformat: ${ref}`);
    if (kind === "background" && !info) throw new Error(`Bildgröße der Hintergrundkarte nicht lesbar: ${ref}`);
    files.set(ref, { ref, path, bytes, mimeType, width: info?.width ?? null, height: info?.height ?? null, kind });
  }
  return files;
}

function chooseProject(projects: MapProject[], id: string | undefined, command: string): MapProject {
  if (id) {
    const project = projects.find((entry) => entry.id === id);
    if (!project) throw new Error(`Karte „${id}“ gibt es in diesem Zoo nicht.`);
    return project;
  }
  if (projects[0]) return projects[0];
  if (command === "export") throw new Error("Dieser Zoo hat noch keine Karte.");
  // A zoo that was never opened in the editor: the pack fills a new, empty map.
  console.log("Dieser Zoo hat noch keine Karte; das Paket füllt eine neue, leere Karte.");
  return createEmptyProject();
}

async function main() {
  const options = parseArguments(process.argv.slice(2).filter((argument) => argument !== "--"));
  const email = process.env.ZOOBROO_EMAIL, password = process.env.ZOOBROO_PASSWORD;
  if (!email || !password) throw new Error("Bitte ZOOBROO_EMAIL und ZOOBROO_PASSWORD setzen (Konto mit Bearbeitungsrechten für den Zoo).");

  const pack = options.command === "export" ? undefined : await readPack(options.file);
  const files = pack ? await readFiles(pack, options.file) : new Map();

  const services = await createSessionServices(await environment(options.target));
  await services.auth.signIn(email, password);
  const zoo = services.repositories.forZoo(options.zoo);
  const project = chooseProject(await zoo.contentRepository.list(), options.project, options.command);
  console.log(`Zoo ${options.zoo} · Karte ${project.id} (${project.items.length} Punkte, ${project.categories.length} Kategorien)`);

  if (options.command === "export") {
    await writeFile(options.file, `${JSON.stringify(exportContentPack(project), null, 2)}\n`);
    console.log(`Exportiert nach ${options.file}`);
    return;
  }

  const assets = await zoo.assetRepository.list();
  const background = pack!.background ? files.get(pack!.background.file) : undefined;
  const backgroundSize = background?.width && background.height ? { width: background.width, height: background.height } : undefined;
  // Plan: placeholder ids, nothing is uploaded. Apply: reuse a stored file with the same name and size.
  const uploaded = new Map<string, string>();
  if (options.command === "apply") {
    for (const file of files.values()) {
      const name = file.path.split(/[\\/]/).pop()!;
      const existing = assets.find((asset) => asset.name === name && asset.size === file.bytes.byteLength && asset.kind === file.kind);
      if (existing) { uploaded.set(file.ref, existing.id); continue; }
      const asset = await zoo.assetRepository.put({ blob: new Blob([file.bytes], { type: file.mimeType }), name, mimeType: file.mimeType, kind: file.kind, width: file.width, height: file.height });
      uploaded.set(file.ref, asset.id);
      console.log(`  hochgeladen: ${file.ref}`);
    }
  }
  const result = applyContentPack(project, pack, {
    fileAssetId: (ref) => uploaded.get(ref) ?? `neu:${ref}`,
    assets,
    backgroundSize,
  });
  for (const line of describeContentPackChanges(result.changes)) console.log(line);
  if (options.command === "plan") {
    console.log(`Nur geprüft, nichts gespeichert. ${files.size} Datei(en) würden hochgeladen, sofern nicht schon vorhanden.`);
    return;
  }
  if (result.changes.every((change) => change.action === "unchanged")) {
    console.log("Keine Änderungen, Entwurf nicht gespeichert.");
    return;
  }
  await zoo.contentRepository.save(result.project);
  console.log("Entwurf gespeichert. Veröffentlichen bitte im Editor.");
}

main().then(() => process.exit(0), (error) => {
  console.error(error instanceof DraftConflictError
    ? `${error.message}\nDer Entwurf wurde gerade im Editor geändert. Bitte den Befehl erneut ausführen.`
    : error instanceof Error ? error.message : error);
  process.exit(1);
});
