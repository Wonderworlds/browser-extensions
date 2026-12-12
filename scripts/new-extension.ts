/**
 * Creates a new extension in apps/<name> from packages/template.
 *
 *   bun run new <name> [--display-name "My Extension"] [--description "..."] [--skip-install]
 */
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { colorFromName, writeIcons } from "./generate-icons";

const REPO_ROOT = resolve(import.meta.dir, "..");
const EXCLUDED = /(^|\/)(node_modules|\.output|\.wxt)(\/|$)/;
const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export interface CreateExtensionOptions {
  name: string;
  displayName?: string;
  description?: string;
  /** Directory receiving the new extension. Defaults to `<repo>/apps`. */
  appsDir?: string;
  /** Template directory. Defaults to `<repo>/packages/template`. */
  templateDir?: string;
}

export function validateName(name: string): void {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(`Invalid name "${name}": use kebab-case, e.g. "tab-manager".`);
  }
}

/** "tab-manager" -> "Tab Manager" */
export function toDisplayName(name: string): string {
  return name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

async function updateJson(path: string, update: (json: Record<string, unknown>) => void) {
  const file = Bun.file(path);
  const json = (await file.json()) as Record<string, unknown>;
  update(json);
  await Bun.write(path, `${JSON.stringify(json, null, 2)}\n`);
}

async function replaceInFile(path: string, replacements: [string | RegExp, string][]) {
  let text = await Bun.file(path).text();
  for (const [search, value] of replacements) {
    text =
      typeof search === "string" ? text.replaceAll(search, value) : text.replace(search, value);
  }
  await Bun.write(path, text);
}

/** Copies the template and personalises it. Returns the new extension's directory. */
export async function createExtension({
  name,
  displayName = toDisplayName(name),
  description = `${displayName} browser extension.`,
  appsDir = join(REPO_ROOT, "apps"),
  templateDir = join(REPO_ROOT, "packages/template"),
}: CreateExtensionOptions): Promise<string> {
  validateName(name);
  const target = join(appsDir, name);
  if (await Bun.file(join(target, "package.json")).exists()) {
    throw new Error(`apps/${name} already exists.`);
  }

  const files = new Bun.Glob("**/*").scan({ cwd: templateDir, dot: true, onlyFiles: true });
  for await (const file of files) {
    if (!EXCLUDED.test(file)) {
      await Bun.write(join(target, file), Bun.file(join(templateDir, file)));
    }
  }

  await updateJson(join(target, "package.json"), (pkg) => {
    pkg["name"] = `@apps/${name}`;
    pkg["description"] = description;
    pkg["version"] = "0.1.0";
  });

  for (const locale of ["en", "fr"]) {
    const messages = join(target, "public/_locales", locale, "messages.json");
    if (await Bun.file(messages).exists()) {
      await updateJson(messages, (json) => {
        json["extName"] = { message: displayName, description: "Extension name" };
        json["extDescription"] = { message: description };
      });
    }
  }

  await replaceInFile(join(target, "src/entrypoints/content/index.tsx"), [
    ['name: "template-widget"', `name: "${name}-widget"`],
  ]);
  await replaceInFile(join(target, "README.md"), [
    [/^# .*$/m, `# ${displayName}`],
    [/^> .*$/m, `> ${description}`],
  ]);
  await writeIcons(join(target, "public/icon"), colorFromName(name));

  return target;
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      "display-name": { type: "string" },
      description: { type: "string" },
      "skip-install": { type: "boolean", default: false },
    },
  });
  const [name] = positionals;
  if (!name) {
    console.error('Usage: bun run new <name> [--display-name "..."] [--description "..."]');
    process.exit(1);
  }

  try {
    const target = await createExtension({
      name,
      ...(values["display-name"] ? { displayName: values["display-name"] } : {}),
      ...(values.description ? { description: values.description } : {}),
    });
    console.log(`✔ Created ${target.replace(`${dirname(REPO_ROOT)}/`, "")}`);
    if (!values["skip-install"]) {
      await Bun.$`bun install`.cwd(REPO_ROOT);
    }
    console.log(`
Next steps:
  bun --filter @apps/${name} dev     # Chrome with hot reload
  bun --filter @apps/${name} build   # production build in apps/${name}/.output
  bun --filter @apps/${name} zip     # store-ready zip

Read GUIDELINES.md before writing code, then replace the placeholder icons in public/icon.`);
  } catch (error) {
    console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
