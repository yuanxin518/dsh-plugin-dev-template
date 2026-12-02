import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { parseYaml } from './yaml.mjs';
import { validateFeature } from './schema.mjs';

const MAX_YAML_BYTES = 512 * 1024; // 512 KiB per feature YAML
const MAX_SCAN_DEPTH = 3;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'skill', 'skills', 'assets', 'references', 'scripts']);

function isYamlFile(name) {
  const ext = extname(name).toLowerCase();
  return ext === '.yaml' || ext === '.yml';
}

function collectYamlFiles(rootDir, depth = 0, out = []) {
  if (!rootDir || !existsSync(rootDir)) return out;
  let stat;
  try {
    stat = statSync(rootDir);
  } catch {
    return out;
  }
  if (!stat.isDirectory()) return out;

  let entries;
  try {
    entries = readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }

  // Prefer feature.yaml / feature.yml if present in a subdirectory
  const featureManifest = entries.find(
    e => e.isFile() && (e.name.toLowerCase() === 'feature.yaml' || e.name.toLowerCase() === 'feature.yml'),
  );
  if (featureManifest) {
    out.push(join(rootDir, featureManifest.name));
    return out;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = join(rootDir, entry.name);
    if (entry.isFile() && isYamlFile(entry.name)) {
      out.push(full);
    } else if (entry.isDirectory() && depth < MAX_SCAN_DEPTH) {
      if (SKIP_DIRS.has(entry.name.toLowerCase()) || entry.name.startsWith('_')) continue;
      collectYamlFiles(full, depth + 1, out);
    }
  }
  return out;
}

/**
 * Scan built-in and configured directories for YAML feature definitions.
 * Returns { features, diagnostics, dirs }.
 */
export function loadFeatures({ builtinDir, extraDirs = [] }) {
  const dirs = [];
  const seenDirs = new Set();
  for (const raw of [builtinDir, ...(Array.isArray(extraDirs) ? extraDirs : [])]) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const abs = resolve(raw.trim());
    const key = abs.toLowerCase();
    if (seenDirs.has(key)) continue;
    seenDirs.add(key);
    dirs.push({
      path: abs,
      builtin: abs.toLowerCase() === resolve(builtinDir).toLowerCase(),
      exists: existsSync(abs),
    });
  }

  const files = [];
  const seenFiles = new Set();
  for (const d of dirs) {
    if (!d.exists) continue;
    for (const f of collectYamlFiles(d.path, 0, [])) {
      const k = f.toLowerCase();
      if (!seenFiles.has(k)) {
        seenFiles.add(k);
        files.push({ path: f, builtin: d.builtin });
      }
    }
  }

  const features = [];
  const diagnostics = [];
  const seenIds = new Map();

  for (const { path: filePath, builtin } of files) {
    try {
      const st = statSync(filePath);
      if (st.size > MAX_YAML_BYTES) {
        diagnostics.push({ filePath, errors: [`文件体积超过限制 (${st.size} > ${MAX_YAML_BYTES} bytes)`] });
        continue;
      }
      const rawText = readFileSync(filePath, 'utf8');
      const parsed = parseYaml(rawText);
      const checked = validateFeature(parsed, filePath);
      if (!checked.ok) {
        diagnostics.push({ filePath, errors: checked.errors });
        continue;
      }
      const feat = { ...checked.feature, builtin };
      if (seenIds.has(feat.id)) {
        diagnostics.push({
          filePath,
          errors: [`功能 id "${feat.id}" 与 ${seenIds.get(feat.id)} 重复，已跳过`],
        });
        continue;
      }
      seenIds.set(feat.id, filePath);
      features.push(feat);
    } catch (err) {
      diagnostics.push({
        filePath,
        errors: [err?.message ?? String(err)],
      });
    }
  }

  features.sort((a, b) => a.category.localeCompare(b.category, 'zh-CN') || a.name.localeCompare(b.name, 'zh-CN'));

  return { features, diagnostics, dirs };
}
