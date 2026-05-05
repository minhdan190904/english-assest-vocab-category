import fs from "node:fs/promises";
import path from "node:path";

const DATA_DIR = path.resolve("data");
const WORDS_DIR = path.resolve("output/words");
const OUTPUT_DIR = path.resolve("output/categories");

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

const CATEGORIES = [
  "uncategorized",
  "daily",
  "people",
  "family",
  "home",
  "food",
  "travel",
  "transport",
  "education",
  "work",
  "business",
  "technology",
  "science",
  "nature",
  "environment",
  "health",
  "sports",
  "culture",
  "society",
];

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

function normalizeWord(word) {
  return String(word || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizeLevel(level) {
  const value = String(level || "A1").trim().toUpperCase();
  return LEVELS.includes(value) ? value : "A1";
}

function normalizeCategory(category) {
  const value = String(category || "uncategorized")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");

  return CATEGORIES.includes(value) ? value : "uncategorized";
}

function createBuckets() {
  const buckets = {};

  for (const category of CATEGORIES) {
    buckets[category] = [];
  }

  return buckets;
}

function getEntryWord(entry) {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry.word === "string") return entry.word;
  return "";
}

function buildDataMap(dataEntries) {
  const map = new Map();

  for (const entry of dataEntries) {
    const word = getEntryWord(entry);
    const key = normalizeWord(word);

    if (!key) continue;

    if (!map.has(key)) {
      map.set(key, []);
    }

    map.get(key).push(entry);
  }

  return map;
}

function normalizeWordItem(item, fileName, index) {
  if (typeof item === "string") {
    return {
      word: item.trim(),
      level: "A1",
      category: "uncategorized",
    };
  }

  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`${fileName}[${index}] is invalid`);
  }

  if (!item.word) {
    throw new Error(`${fileName}[${index}] missing word`);
  }

  return {
    word: String(item.word).trim(),
    level: normalizeLevel(item.level),
    category: normalizeCategory(item.category || item.category_name),
  };
}

function mergeFullEntry(sourceEntry, wordInfo) {
  const word = wordInfo.word;
  const level = normalizeLevel(wordInfo.level);
  const category = normalizeCategory(wordInfo.category);

  if (sourceEntry && typeof sourceEntry === "object" && !Array.isArray(sourceEntry)) {
    const {
      word: oldWord,
      level: oldLevel,
      category: oldCategory,
      category_name,
      category_index,
      confidence,
      source,
      processed_at,
      ...rest
    } = sourceEntry;

    return {
      word,
      level,
      category,
      ...rest,
    };
  }

  return {
    word,
    level,
    category,
  };
}

async function main() {
  console.log("SCRIPT STARTED");
  console.log("Data input:", DATA_DIR);
  console.log("Words input:", WORDS_DIR);
  console.log("Categories output:", OUTPUT_DIR);

  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  const buckets = createBuckets();
  const allWords = [];
  const summary = [];
  const skippedFiles = [];
  const invalidItems = [];
  const missingDataEntries = [];

  for (const letter of LETTERS) {
    const dataFileName = `${letter}.json`;
    const wordsFileName = `${letter}_words.json`;

    const dataPath = path.join(DATA_DIR, dataFileName);
    const wordsPath = path.join(WORDS_DIR, wordsFileName);

    const dataEntries = await readJson(dataPath, []);
    const wordItems = await readJson(wordsPath, null);

    if (!Array.isArray(wordItems)) {
      console.warn(`Skip ${wordsFileName}: missing or not array`);
      skippedFiles.push({
        file: wordsFileName,
        reason: "missing_or_not_array",
      });
      continue;
    }

    if (!Array.isArray(dataEntries)) {
      console.warn(`Skip ${dataFileName}: missing or not array`);
      skippedFiles.push({
        file: dataFileName,
        reason: "missing_or_not_array",
      });
      continue;
    }

    const dataMap = buildDataMap(dataEntries);

    let count = 0;

    for (let index = 0; index < wordItems.length; index++) {
      try {
        const wordInfo = normalizeWordItem(wordItems[index], wordsFileName, index);

        if (!wordInfo.word) {
          invalidItems.push({
            file: wordsFileName,
            index,
            item: wordItems[index],
            reason: "empty_word",
          });
          continue;
        }

        const key = normalizeWord(wordInfo.word);
        const matchedEntries = dataMap.get(key);
        const sourceEntry = matchedEntries?.shift() || null;

        if (!sourceEntry) {
          missingDataEntries.push({
            file: wordsFileName,
            index,
            word: wordInfo.word,
            reason: `Cannot find matching word in data/${dataFileName}`,
          });
        }

        const fullEntry = mergeFullEntry(sourceEntry, wordInfo);

        buckets[fullEntry.category].push(fullEntry);
        allWords.push(fullEntry);

        count++;
      } catch (error) {
        invalidItems.push({
          file: wordsFileName,
          index,
          item: wordItems[index],
          reason: error.message,
        });
      }
    }

    console.log(`Processed ${wordsFileName}: ${count} words`);
  }

  for (const category of CATEGORIES) {
    buckets[category].sort((a, b) => {
      return String(a.word || "").localeCompare(String(b.word || ""));
    });

    await writeJson(path.join(OUTPUT_DIR, `${category}.json`), buckets[category]);

    summary.push({
      category,
      file: `${category}.json`,
      count: buckets[category].length,
    });

    console.log(`Saved ${category}.json: ${buckets[category].length} words`);
  }

  allWords.sort((a, b) => {
    return String(a.word || "").localeCompare(String(b.word || ""));
  });

  const categoryMap = Object.fromEntries(
    CATEGORIES.map((category) => [
      category,
      buckets[category].map((entry) => entry.word),
    ])
  );

  await writeJson(path.join(OUTPUT_DIR, "all_words.json"), allWords);
  await writeJson(path.join(OUTPUT_DIR, "category_map.json"), categoryMap);
  await writeJson(path.join(OUTPUT_DIR, "summary.json"), summary);
  await writeJson(path.join(OUTPUT_DIR, "skipped_files.json"), skippedFiles);
  await writeJson(path.join(OUTPUT_DIR, "invalid_items.json"), invalidItems);
  await writeJson(path.join(OUTPUT_DIR, "missing_data_entries.json"), missingDataEntries);

  console.log("\nDone.");
  console.log(`Total words: ${allWords.length}`);
  console.log(`Skipped files: ${skippedFiles.length}`);
  console.log(`Invalid items: ${invalidItems.length}`);
  console.log(`Missing data matches: ${missingDataEntries.length}`);
  console.log(`Output folder: ${OUTPUT_DIR}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});