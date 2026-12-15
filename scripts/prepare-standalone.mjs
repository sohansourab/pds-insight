import { cp, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const standaloneDirectory = path.join(projectRoot, ".next", "standalone");

async function isDirectory(target) {
  try {
    return (await stat(target)).isDirectory();
  } catch {
    return false;
  }
}

if (!(await isDirectory(standaloneDirectory))) {
  console.error("Standalone build output not found. Run `npm run build` before `npm run start`.");
  process.exit(1);
}

const copies = [
  {
    source: path.join(projectRoot, ".next", "static"),
    destination: path.join(standaloneDirectory, ".next", "static"),
    required: true,
  },
  {
    source: path.join(projectRoot, "public"),
    destination: path.join(standaloneDirectory, "public"),
    required: false,
  },
];

for (const entry of copies) {
  if (!(await isDirectory(entry.source))) {
    if (entry.required) {
      console.error(
        `Required directory is missing: ${path.relative(projectRoot, entry.source)}. Run \`npm run build\` first.`,
      );
      process.exit(1);
    }
    console.info(`Skipping missing directory: ${path.relative(projectRoot, entry.source)}`);
    continue;
  }

  await rm(entry.destination, { recursive: true, force: true });
  await cp(entry.source, entry.destination, { recursive: true });
  console.info(
    `Copied ${path.relative(projectRoot, entry.source)} -> ${path.relative(projectRoot, entry.destination)}`,
  );
}
