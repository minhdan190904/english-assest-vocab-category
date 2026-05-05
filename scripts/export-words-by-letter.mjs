import fs from "node:fs/promises";
import path from "node:path";

const INPUT_DIR = path.resolve("data");
const OUTPUT_DIR = path.resolve("output/words");

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

function getWord(entry) {
  if (typeof entry === "string") return entry.trim();
  if (entry && typeof entry.word === "string") return entry.word.trim();
  return "";
}

function uniqueWords(words) {
  const seen = new Set();
  const result = [];

  for (const word of words) {
    const key = word.toLowerCase();

    if (!word || seen.has(key)) continue;

    seen.add(key);
    result.push(word);
  }

  return result;
}

async function readJson(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

async function exportWordsByLetter() {
  console.log("SCRIPT STARTED");
  console.log("Input:", INPUT_DIR);
  console.log("Output:", OUTPUT_DIR);

  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  const summary = [];

  for (const letter of LETTERS) {
    const inputPath = path.join(INPUT_DIR, `${letter}.json`);
    const outputPath = path.join(OUTPUT_DIR, `${letter}_words.json`);

    const entries = await readJson(inputPath, null);

    if (!Array.isArray(entries)) {
      console.warn(`Skip ${letter}.json: missing or not an array`);
      continue;
    }

    const words = uniqueWords(entries.map(getWord));

    await writeJson(outputPath, words);

    summary.push({
      letter,
      input_file: `${letter}.json`,
      output_file: `${letter}_words.json`,
      count: words.length,
    });

    console.log(`Saved ${letter}_words.json: ${words.length} words`);
  }

  await writeJson(path.join(OUTPUT_DIR, "summary.json"), summary);

  console.log("\nDone.");
  console.log(`Output folder: ${OUTPUT_DIR}`);
}

exportWordsByLetter().catch((error) => {
  console.error(error);
  process.exit(1);
});