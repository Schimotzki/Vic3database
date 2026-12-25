import fs from 'node:fs';
import path from 'node:path';

const gameRoot = process.env.VIC3_GAME_ROOT || 'D:/SteamLibrary/steamapps/common/Victoria 3/game';
const commonRoot = path.join(gameRoot, 'common');
const output = path.resolve('docs', 'worklog', 'vic3-script-definition-inventory.json');

function stripComment(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"' && line[i - 1] !== '\\') quoted = !quoted;
    if (line[i] === '#' && !quoted) return line.slice(0, i);
  }
  return line;
}

function expandBraces(line) {
  let quoted = false;
  let result = '';
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && line[i - 1] !== '\\') quoted = !quoted;
    if (!quoted && (char === '{' || char === '}')) {
      result += `\n${char}\n`;
    } else {
      result += char;
    }
  }
  return result.split(/\r?\n/).map((part) => part.trim()).filter(Boolean);
}

function parseFile(filePath, category) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const definitions = [];
  const fields = new Map();
  const stack = [];
  let depth = 0;
  let current = null;
  for (let lineNumber = 1; lineNumber <= lines.length; lineNumber += 1) {
    const raw = lines[lineNumber - 1];
    const parts = expandBraces(stripComment(raw));
    for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
      let line = parts[partIndex];
      if (parts[partIndex + 1] === '{') {
        const typed = line.match(/^(.*?=\s*)(rgb|hsv|hsv360)\s*$/i);
        if (typed) line = typed[1].trim();
      }
      const open = line.match(/^(?:"([^"]+)"|([A-Za-z0-9_:.@|-]+))\s*(?:\?=|=)\s*$/);
      if (open) {
        const name = open[1] ?? open[2];
        const isDefinition = depth === 0;
        if (isDefinition) {
          const definitionName = name;
          current = { name: definitionName, file: path.relative(gameRoot, filePath).replaceAll('\\', '/'), line: lineNumber };
          definitions.push(current);
        } else if (current) {
          const definitionIndex = stack.findIndex((item) => item.isDefinition && item.definitionName === current.name);
          const nestedPath = stack.slice(definitionIndex + 1).map((item) => item.name);
          const fieldPath = `${current.name}.${[...nestedPath, name].join('.')}`;
          const sourceFile = path.relative(gameRoot, filePath).replaceAll('\\', '/');
          const prior = fields.get(`${sourceFile}:${fieldPath}`) || { path: fieldPath, file: sourceFile, line: lineNumber, scope: `definition:${category}`, evidence: 'static-source', count: 0 };
          prior.count += 1;
          fields.set(`${sourceFile}:${fieldPath}`, prior);
        }
        stack.push({ name, isDefinition, definitionName: isDefinition ? current.name : null });
        depth += 1;
        if (parts[partIndex + 1] === '{') partIndex += 1;
        continue;
      }
      if (line === '{') {
        stack.push({ name: '[]', isDefinition: false, definitionName: null });
        depth += 1;
        continue;
      }
      if (line === '}') {
        depth -= 1;
        const frame = stack.pop();
        if (frame?.isDefinition) {
          const parent = [...stack].reverse().find((item) => item.isDefinition);
          current = parent ? definitions.find((item) => item.name === parent.definitionName) : null;
        }
        continue;
      }
      if (depth > 0) {
        const assignment = line.match(/^(?:"([^"]+)"|([A-Za-z0-9_:.@|-]+))\s*(?:\?=|=)\s*(.*)$/);
        if (assignment && current) {
          const fieldName = assignment[1] ?? assignment[2];
          const value = assignment[3];
          const definitionIndex = stack.findIndex((item) => item.isDefinition && item.definitionName === current.name);
          const nestedPath = stack.slice(definitionIndex + 1).map((item) => item.name);
          const fieldPath = `${current.name}.${[...nestedPath, fieldName].join('.')}`;
          const prior = fields.get(`${path.relative(gameRoot, filePath).replaceAll('\\', '/')}:${fieldPath}`) || { path: fieldPath, file: path.relative(gameRoot, filePath).replaceAll('\\', '/'), line: lineNumber, scope: `definition:${category}`, evidence: 'static-source', count: 0 };
          prior.count += 1;
          fields.set(`${prior.file}:${fieldPath}`, prior);
          if (value === '{') {
            stack.push({ name: fieldName, isDefinition: false, definitionName: null });
            depth += 1;
          }
        }
      }
    }
  }
  return { definitions, fields: [...fields.values()] };
}

const categories = [];
for (const dirent of fs.readdirSync(commonRoot, { withFileTypes: true }).filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
  const categoryPath = path.join(commonRoot, dirent.name);
  const files = [];
  const definitions = [];
  const fieldMap = new Map();
  for (const file of fs.readdirSync(categoryPath, { withFileTypes: true }).filter((item) => item.isFile() && /\.txt$/i.test(item.name)).sort((a, b) => a.name.localeCompare(b.name))) {
    const filePath = path.join(categoryPath, file.name);
    const parsed = parseFile(filePath, dirent.name);
    if (!parsed.definitions.length) continue;
    files.push(path.relative(gameRoot, filePath).replaceAll('\\', '/'));
    definitions.push(...parsed.definitions);
    for (const field of parsed.fields) {
      const key = field.path;
      const prior = fieldMap.get(`${field.file}:${key}`) || { ...field, count: 0 };
      prior.count += field.count;
      fieldMap.set(key, prior);
    }
  }
  if (definitions.length) categories.push({ name: dirent.name, files, definitions, fields: [...fieldMap.values()] });
}

const stats = {
  categories: categories.length,
  files: categories.reduce((sum, category) => sum + category.files.length, 0),
  definitions: categories.reduce((sum, category) => sum + category.definitions.length, 0),
  fields: categories.reduce((sum, category) => sum + category.fields.length, 0),
};
const inventory = {
  schema: 'vic3-script-definition-inventory/v1',
  source: { version: '1.13.11', root: gameRoot.replaceAll('\\', '/'), evidence: 'static-source' },
  stats,
  categories,
};
fs.writeFileSync(output, `${JSON.stringify(inventory)}\n`, 'utf8');
console.log(`generated ${output}`);
console.log(JSON.stringify(stats));
