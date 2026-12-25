import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const candidates = [
  path.join(rootDir, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"),
  path.join(rootDir, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs"),
  path.join(rootDir, "node_modules", "pdfjs-dist", "build", "pdf.worker.mjs"),
];

const source = candidates.find((p) => fs.existsSync(p));
if (!source) {
  console.warn("[copy-pdf-worker] pdf.worker.min.mjs not found yet; skipping.");
  process.exit(0);
}

const publicDir = path.join(rootDir, "public");
fs.mkdirSync(publicDir, { recursive: true });
const destination = path.join(publicDir, "pdf.worker.min.mjs");
fs.copyFileSync(source, destination);
console.log(`[copy-pdf-worker] Copied ${path.relative(rootDir, source)} -> public/pdf.worker.min.mjs`);
