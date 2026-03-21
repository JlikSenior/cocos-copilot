import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const p = path.join(__dirname, "..", "source", "actions-schema.ts");
let s = fs.readFileSync(p, "utf8");
// Use English line when both description and description_en exist (same indent).
s = s.replace(
  /\n(\s*)description:\s*"[^"]*",\s*\n\1description_en:\s*"((?:[^"\\]|\\.)*)"/g,
  '\n$1description: "$2"',
);
fs.writeFileSync(p, s);
console.log("Merged description_en into description in", p);
