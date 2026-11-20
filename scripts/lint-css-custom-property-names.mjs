import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postcss from "postcss";

const cssRoot = path.resolve("public/styles");

async function findCssFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return findCssFiles(entryPath);
      return entry.isFile() && entry.name.endsWith(".css") ? [entryPath] : [];
    }),
  );
  return nested.flat();
}

function findRepeatedNameSegment(property) {
  const words = property.slice(2).split("-");
  const maxSegmentLength = Math.min(8, Math.floor(words.length / 2));

  for (let length = maxSegmentLength; length >= 2; length -= 1) {
    for (let first = 0; first <= words.length - length; first += 1) {
      const segment = words.slice(first, first + length).join("-");
      for (let second = first + length; second <= words.length - length; second += 1) {
        if (words.slice(second, second + length).join("-") === segment) {
          return segment;
        }
      }
    }
  }

  return null;
}

const files = (await findCssFiles(cssRoot)).sort();
const violations = [];

for (const file of files) {
  const root = postcss.parse(await readFile(file, "utf8"), { from: file });
  const customProperties = [];
  root.walkDecls((declaration) => {
    if (!declaration.prop.startsWith("--")) return;
    customProperties.push(declaration);
  });
  const declaredNames = new Set(customProperties.map((declaration) => declaration.prop));

  for (const declaration of customProperties) {
    const repeatedSegment = findRepeatedNameSegment(declaration.prop);
    const numberedLocalBase = declaration.prop.match(/^(.*)-\d+$/);
    if (repeatedSegment) {
      violations.push({
        file: path.relative(process.cwd(), file).replaceAll("\\", "/"),
        line: declaration.source?.start?.line ?? 1,
        property: declaration.prop,
        reason: `repeats "${repeatedSegment}"`,
      });
    }
    if (
      declaration.prop.includes("-local-")
      && numberedLocalBase
      && declaredNames.has(numberedLocalBase[1])
    ) {
      violations.push({
        file: path.relative(process.cwd(), file).replaceAll("\\", "/"),
        line: declaration.source?.start?.line ?? 1,
        property: declaration.prop,
        reason: `adds a numeric suffix to existing "${numberedLocalBase[1]}"`,
      });
    }
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    console.error(
      `[css-custom-property-repeated-context] ${violation.file}:${violation.line} ` +
      `${violation.property} ${violation.reason}.`,
    );
  }
  process.exitCode = 1;
} else {
  console.log("CSS custom properties contain no repeated context segments or numbered local aliases.");
}
