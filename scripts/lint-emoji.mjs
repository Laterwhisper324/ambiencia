#!/usr/bin/env node
/**
 * lint-emoji.mjs
 * Falha com codigo de saida 1 caso qualquer emoji Unicode ou simbolo-icone de texto
 * esteja presente no codigo-fonte, configuracoes ou documentacao do projeto.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const IGNORED_DIRS = new Set([
  '.git',
  '.agents',
  '.maestri',
  'node_modules',
  'dist',
  'uploads',
  'data',
  '.vercel',
]);

const IGNORED_FILES = new Set([
  'package-lock.json',
  'skills-lock.json',
  'tsconfig.app.tsbuildinfo',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.html',
  '.svg',
  '.md',
  '.yml',
  '.yaml',
  '.txt',
  '.env',
  '.example',
]);

// Extended_Pictographic + Variation Selector (FE0F) + ZWJ (200D) + text-icon symbols:
// U+2713 check, U+2715 mult, U+2714 heavy check, U+2716 heavy mult,
// U+2605 star, U+2606 white star, U+25B6 play, U+23F8 pause, U+23ED next,
// U+266A eighth note, U+266B beamed notes, U+25CF black circle,
// U+25C0 left triangle, U+2192 right arrow, U+26A0 warning, U+2764 heart
const FORBIDDEN_RE =
  /\p{Extended_Pictographic}|[\uFE0F\u200D\u2713\u2715\u2714\u2716\u2605\u2606\u25B6\u23F8\u23ED\u266A\u266B\u25CF\u25C0\u2192\u26A0\u2764]/gu;

function shouldScanFile(filePath) {
  const base = path.basename(filePath);
  if (IGNORED_FILES.has(base)) return false;
  if (base === 'Dockerfile' || base.startsWith('.env')) return true;
  const ext = path.extname(base).toLowerCase();
  return TEXT_EXTENSIONS.has(ext);
}

function walk(dir, results = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), results);
    } else if (entry.isFile()) {
      const fullPath = path.join(dir, entry.name);
      if (shouldScanFile(fullPath)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

const files = walk(ROOT);
const findings = [];

for (const filePath of files) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const matches = [...line.matchAll(FORBIDDEN_RE)];
    if (matches.length > 0) {
      const relPath = path.relative(ROOT, filePath).replace(/\\/g, '/');
      const codes = matches.map(
        (m) => `U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`
      );
      findings.push({
        file: relPath,
        line: i + 1,
        codes: [...new Set(codes)],
        snippet: line.trim().slice(0, 120),
      });
    }
  }
}

if (findings.length > 0) {
  console.error(`[lint:emoji] Encontradas ${findings.length} ocorrencia(s) proibida(s):`);
  for (const item of findings) {
    console.error(`  - ${item.file}:${item.line} [${item.codes.join(', ')}] ${item.snippet}`);
  }
  process.exit(1);
}

console.log(`[lint:emoji] OK - 0 emojis ou simbolos-icone encontrados em ${files.length} arquivos.`);
