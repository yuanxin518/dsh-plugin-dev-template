#!/usr/bin/env node
// 一键从模板生成新插件目录。
// 用法：
//   node scaffold/new-plugin.mjs <A|B> <plugin-id> [--zh 中文名] [--en EnglishName] [--out 输出目录] [--force]
// 说明：
//   A = 形态A 原生分栏工作台；B = 形态B 设计系统工作台。也接受完整目录名 A-native-split / B-design-system。
//   会把模板里的 __PLUGIN_ID__ / __DISPLAY_ZH__ / __DISPLAY_EN__ 占位符替换为实际值。
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = resolve(__dirname, '..', 'templates');

const ALIASES = {
  a: 'A-native-split',
  'a-native-split': 'A-native-split',
  b: 'B-design-system',
  'b-design-system': 'B-design-system',
};

const TEXT_EXT = new Set([
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.json', '.yml', '.yaml',
  '.md', '.css', '.html', '.svg', '.txt', '.gitignore',
]);

function usage() {
  console.log(`用法: node scaffold/new-plugin.mjs <A|B> <plugin-id> [--zh 中文名] [--en EnglishName] [--out 输出目录] [--force]

  A  形态A 原生分栏工作台（无构建 / React.createElement / ui.schema.yaml）
  B  形态B 设计系统工作台（JSX + Tailwind + Radix/shadcn + esbuild）

示例:
  node scaffold/new-plugin.mjs A my-panel --zh "我的面板" --en "My Panel"
  node scaffold/new-plugin.mjs B my-panel --zh "我的面板" --en "My Panel" --out ./plugins/my-panel`);
}

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = 'true';
      }
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const from = join(src, entry.name);
    const to = join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(from, to);
    } else if (entry.isFile()) {
      copyFileSync(from, to);
    }
  }
}

function replaceTokens(root, tokens) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) {
      replaceTokens(full, tokens);
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase();
      const nameAsExt = entry.name.toLowerCase();
      if (ext && !TEXT_EXT.has(ext) && nameAsExt !== '.gitignore') continue;
      let text;
      try {
        text = readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      let out = text;
      for (const [token, value] of Object.entries(tokens)) {
        out = out.split(token).join(value);
      }
      if (out !== text) writeFileSync(full, out, 'utf8');
    }
  }
}

function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const [templateArg, pluginId] = pos;

  if (!templateArg || !pluginId) {
    usage();
    process.exit(1);
  }

  const templateName = ALIASES[String(templateArg).toLowerCase()];
  if (!templateName) {
    console.error(`✗ 未知模板 "${templateArg}"，请用 A 或 B（或 A-native-split / B-design-system）。`);
    process.exit(1);
  }

  if (!/^[a-z][a-z0-9-]*$/.test(pluginId)) {
    console.error(`✗ 插件标识 "${pluginId}" 不合法：需以小写字母开头，只含小写字母/数字/连字符，如 my-panel。`);
    process.exit(1);
  }

  const zh = flags.zh && flags.zh !== 'true' ? flags.zh : pluginId;
  const en = flags.en && flags.en !== 'true' ? flags.en : pluginId;
  const srcTemplate = join(TEMPLATES_DIR, templateName);
  if (!existsSync(srcTemplate)) {
    console.error(`✗ 模板不存在: ${srcTemplate}`);
    process.exit(1);
  }

  const outDir = resolve(flags.out && flags.out !== 'true' ? flags.out : join(process.cwd(), 'plugins', pluginId));
  if (existsSync(outDir) && readdirSync(outDir).length > 0 && flags.force !== 'true') {
    console.error(`✗ 输出目录已存在且非空: ${outDir}\n  如需覆盖请加 --force（会保留目录内其他文件，仅覆盖模板同名文件）。`);
    process.exit(1);
  }

  copyDir(srcTemplate, outDir);
  replaceTokens(outDir, {
    __PLUGIN_ID__: pluginId,
    __DISPLAY_ZH__: zh,
    __DISPLAY_EN__: en,
  });

  const isB = templateName === 'B-design-system';
  console.log(`\n✅ 已生成(${templateName}): ${outDir}\n`);
  console.log('下一步:');
  console.log('  1) 编辑 package.json / cordis.patch.yml / locale / 源码，接入你的业务');
  if (isB) console.log(`  2) 构建:  cd "${outDir}" && pnpm install && node build.mjs`);
  console.log(`  ${isB ? 3 : 2}) 安装:  DSH → 插件(Plugins) → 添加本地目录，选择该目录`);
  console.log('  参考: docs/04-快速生成新插件.md\n');
}

main();
