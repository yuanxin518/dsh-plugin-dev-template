/**
 * Zero-dependency YAML 1.2 subset parser for feature definitions.
 * Supports: mappings, sequences (`- item`), inline arrays (`[a, b]`), inline objects (`{a: 1}`),
 * scalars (string, number, boolean, null), single/double quoted strings, block scalars (`|`, `>`, `|-`, `>-`),
 * and `#` comments. Rejects tabs for indentation, duplicate keys, and unclosed quotes.
 */

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (quote === '"' && ch === '\\') {
        i++;
        continue;
      }
      if (quote === "'" && ch === "'" && line[i + 1] === "'") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else {
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function unescapeDoubleQuoted(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) throw new Error('双引号字符串存在未闭合的转义符');
    const esc = raw[i];
    switch (esc) {
      case 'n': out += '\n'; break;
      case 'r': out += '\r'; break;
      case 't': out += '\t'; break;
      case '\\': out += '\\'; break;
      case '"': out += '"'; break;
      case '/': out += '/'; break;
      case '0': out += '\0'; break;
      case 'u': {
        const hex = raw.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error('无效的 \\uXXXX 转义');
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
        break;
      }
      default: out += esc;
    }
  }
  return out;
}

function parseFlowSequence(text, lineNum) {
  const inner = text.slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  let cur = '';
  let quote = null;
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (quote === '"' && ch === '\\' && i + 1 < inner.length) {
        cur += inner[++i];
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '[' || ch === '{') {
      depth++;
      cur += ch;
    } else if (ch === ']' || ch === '}') {
      depth--;
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      items.push(parseScalar(cur.trim(), lineNum));
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (quote || depth !== 0) throw new Error(`第 ${lineNum} 行存在未闭合的流式数组`);
  if (cur.trim()) items.push(parseScalar(cur.trim(), lineNum));
  return items;
}

function parseFlowMapping(text, lineNum) {
  const inner = text.slice(1, -1).trim();
  if (!inner) return {};
  const obj = {};
  let cur = '';
  let quote = null;
  let depth = 0;
  const parts = [];
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (quote === '"' && ch === '\\' && i + 1 < inner.length) {
        cur += inner[++i];
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '[' || ch === '{') {
      depth++;
      cur += ch;
    } else if (ch === ']' || ch === '}') {
      depth--;
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (quote || depth !== 0) throw new Error(`第 ${lineNum} 行存在未闭合的流式对象`);
  if (cur.trim()) parts.push(cur.trim());
  for (const part of parts) {
    const idx = splitKeyValueIndex(part);
    if (idx < 0) throw new Error(`第 ${lineNum} 行流式对象缺少冒号: ${part}`);
    const key = String(parseScalar(part.slice(0, idx).trim(), lineNum));
    const val = parseScalar(part.slice(idx + 1).trim(), lineNum);
    obj[key] = val;
  }
  return obj;
}

function parseScalar(raw, lineNum) {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'null' || trimmed === '~') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw new Error(`第 ${lineNum} 行双引号字符串未闭合`);
    }
    return unescapeDoubleQuoted(trimmed.slice(1, -1));
  }
  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length < 2) {
      throw new Error(`第 ${lineNum} 行单引号字符串未闭合`);
    }
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return parseFlowSequence(trimmed, lineNum);
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return parseFlowMapping(trimmed, lineNum);
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return trimmed;
}

function splitKeyValueIndex(content) {
  let quote = null;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (quote) {
      if (quote === '"' && ch === '\\') {
        i++;
        continue;
      }
      if (quote === "'" && ch === "'" && content[i + 1] === "'") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else {
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ':' && (i + 1 === content.length || /\s/.test(content[i + 1]))) {
        return i;
      }
    }
  }
  return -1;
}

function preprocessLines(source) {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1;
    const raw = rawLines[i];
    if (/^\t/.test(raw)) {
      throw new Error(`第 ${lineNum} 行不能使用 Tab 缩进，请改用空格`);
    }
    const stripped = stripComment(raw);
    const match = /^( *)(.*)$/.exec(stripped);
    const indent = match[1].length;
    const content = match[2].trimEnd();
    lines.push({ lineNum, indent, content, raw });
  }
  return lines;
}

function skipEmptyAndDocMarkers(lines, idx) {
  while (idx < lines.length) {
    const c = lines[idx].content.trim();
    if (c === '' || c === '---' || c === '...') idx++;
    else break;
  }
  return idx;
}

function parseBlockScalar(lines, startIdx, parentIndent, indicator) {
  const style = indicator[0]; // '|' or '>'
  const chomp = indicator.slice(1); // '', '-', '+'
  let blockIndent = null;
  const collected = [];
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    const rawWithoutCr = line.raw;
    const trimmed = rawWithoutCr.trim();
    if (trimmed === '') {
      collected.push('');
      i++;
      continue;
    }
    const leading = /^( *)/.exec(rawWithoutCr)[1].length;
    if (blockIndent === null) {
      if (leading <= parentIndent) break;
      blockIndent = leading;
    }
    if (leading < blockIndent) break;
    collected.push(rawWithoutCr.slice(blockIndent));
    i++;
  }

  // Trim trailing empty lines according to chomp mode
  let trailingCount = 0;
  for (let k = collected.length - 1; k >= 0 && collected[k] === ''; k--) trailingCount++;
  const core = collected.slice(0, collected.length - trailingCount);

  let text;
  if (style === '|') {
    text = core.join('\n');
  } else {
    // Folded scalar '>': single newlines become spaces, blank lines become newlines
    const paragraphs = [];
    let current = [];
    for (const ln of core) {
      if (ln === '') {
        if (current.length) {
          paragraphs.push(current.join(' '));
          current = [];
        }
        paragraphs.push('');
      } else {
        current.push(ln);
      }
    }
    if (current.length) paragraphs.push(current.join(' '));
    text = paragraphs.join('\n');
  }

  if (chomp === '-') {
    return { value: text, nextIdx: i };
  }
  if (chomp === '+') {
    return { value: text + '\n'.repeat(trailingCount + (core.length ? 1 : 0)), nextIdx: i };
  }
  return { value: core.length ? `${text}\n` : '', nextIdx: i };
}

function parseNode(lines, idx, expectedIndent) {
  idx = skipEmptyAndDocMarkers(lines, idx);
  if (idx >= lines.length) return { value: null, nextIdx: idx };
  const first = lines[idx];
  if (first.indent < expectedIndent) return { value: null, nextIdx: idx };

  if (/^-(?:\s|$)/.test(first.content)) {
    return parseSequence(lines, idx, first.indent);
  }
  return parseMapping(lines, idx, first.indent);
}

function parseSequence(lines, idx, seqIndent) {
  const arr = [];
  while (idx < lines.length) {
    idx = skipEmptyAndDocMarkers(lines, idx);
    if (idx >= lines.length) break;
    const line = lines[idx];
    if (line.indent < seqIndent) break;
    if (line.indent !== seqIndent || !/^-(?:\s|$)/.test(line.content)) break;

    const rest = line.content.slice(1).trimStart();
    if (rest === '') {
      const child = parseNode(lines, idx + 1, seqIndent + 1);
      arr.push(child.value);
      idx = child.nextIdx;
      continue;
    }

    if (/^[|>][+-]?$/.test(rest)) {
      const block = parseBlockScalar(lines, idx + 1, seqIndent, rest);
      arr.push(block.value);
      idx = block.nextIdx;
      continue;
    }

    const kvIdx = splitKeyValueIndex(rest);
    if (kvIdx >= 0) {
      // Inline mapping item starting on same line as `- `
      const itemIndent = line.indent + (line.content.length - rest.length);
      const pseudoLines = [
        { ...line, indent: itemIndent, content: rest },
        ...lines.slice(idx + 1),
      ];
      const mapRes = parseMapping(pseudoLines, 0, itemIndent);
      arr.push(mapRes.value);
      idx = idx + mapRes.nextIdx;
      continue;
    }

    arr.push(parseScalar(rest, line.lineNum));
    idx++;
  }
  return { value: arr, nextIdx: idx };
}

function parseMapping(lines, idx, mapIndent) {
  const obj = {};
  while (idx < lines.length) {
    idx = skipEmptyAndDocMarkers(lines, idx);
    if (idx >= lines.length) break;
    const line = lines[idx];
    if (line.indent < mapIndent) break;
    if (line.indent > mapIndent) {
      throw new Error(`第 ${line.lineNum} 行缩进异常（多出空格）`);
    }
    if (/^-(?:\s|$)/.test(line.content)) break;

    const kvIdx = splitKeyValueIndex(line.content);
    if (kvIdx < 0) {
      throw new Error(`第 ${line.lineNum} 行缺少冒号分隔符: "${line.content}"`);
    }

    const rawKey = line.content.slice(0, kvIdx).trim();
    const key = String(parseScalar(rawKey, line.lineNum));
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      throw new Error(`第 ${line.lineNum} 行存在重复字段 "${key}"`);
    }

    const rest = line.content.slice(kvIdx + 1).trim();
    if (rest === '') {
      const nextNonEmpty = skipEmptyAndDocMarkers(lines, idx + 1);
      if (nextNonEmpty < lines.length) {
        const nextLine = lines[nextNonEmpty];
        const isSeqAtSame = nextLine.indent === mapIndent && /^-(?:\s|$)/.test(nextLine.content);
        if (nextLine.indent > mapIndent || isSeqAtSame) {
          const child = parseNode(lines, nextNonEmpty, nextLine.indent);
          obj[key] = child.value;
          idx = child.nextIdx;
          continue;
        }
      }
      obj[key] = null;
      idx++;
      continue;
    }

    if (/^[|>][+-]?$/.test(rest)) {
      const block = parseBlockScalar(lines, idx + 1, mapIndent, rest);
      obj[key] = block.value;
      idx = block.nextIdx;
      continue;
    }

    obj[key] = parseScalar(rest, line.lineNum);
    idx++;
  }
  return { value: obj, nextIdx: idx };
}

export function parseYaml(source) {
  if (typeof source !== 'string') throw new Error('YAML 内容必须是字符串');
  const lines = preprocessLines(source);
  const start = skipEmptyAndDocMarkers(lines, 0);
  if (start >= lines.length) return {};
  const { value } = parseNode(lines, start, lines[start].indent);
  return value ?? {};
}
