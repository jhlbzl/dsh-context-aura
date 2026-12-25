/**
 * ASAR-aware helper. Usage with the running Electron runtime:
 *   ELECTRON_RUN_AS_NODE=1 <DSH_NODE_EXECUTABLE> tools/probe-packages.cjs list <package> [depth]
 *   ELECTRON_RUN_AS_NODE=1 <DSH_NODE_EXECUTABLE> tools/probe-packages.cjs grep <package> <literal> [maxBytes] [subdir]
 *   ELECTRON_RUN_AS_NODE=1 <DSH_NODE_EXECUTABLE> tools/probe-packages.cjs cat <package> <relative-file>
 */
const fs = require('node:fs');
const path = require('node:path');
const scope = path.dirname(process.env.DSH_INSTALL_DIR);
const [command, packageName, arg] = process.argv.slice(2);
if (!command || !packageName) {
  console.error('usage: probe-packages.cjs <list|grep> <package> [arg]');
  process.exit(2);
}
const root = path.join(scope, packageName);
if (!root.startsWith(scope + path.sep) || !fs.existsSync(root)) {
  console.error('package not found inside shipped scope:', packageName);
  process.exit(1);
}

if (command === 'list') {
  const maxDepth = Number(arg || 3);
  console.log('ROOT', root);
  const walk = (dir, depth, prefix) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const relative = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        if (depth < maxDepth && entry.name !== 'node_modules') {
          console.log(relative + '/');
          walk(path.join(dir, entry.name), depth + 1, relative);
        }
      } else {
        console.log(relative + '  ' + fs.statSync(path.join(dir, entry.name)).size);
      }
    }
  };
  walk(root, 0, '');
} else if (command === 'grep') {
  const needle = arg || '';
  if (!needle) throw new Error('grep needs a literal term');
  const maxBytes = Number(process.argv[5] || 1200000);
  const subdir = process.argv[6] || '';
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|mjs|cjs|ts|tsx|json|md|css)$/.test(entry.name)) {
        if (fs.statSync(full).size <= maxBytes) files.push(full);
      }
    }
  };
  walk(path.join(root, subdir));
  let hits = 0;
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let reported = 0;
    for (let index = 0; index < lines.length; index++) {
      if (!lines[index].includes(needle)) continue;
      hits++;
      if (reported++ < 20) {
        console.log(path.relative(root, file) + ':' + (index + 1) + ': ' +
          lines[index].trim().slice(0, 240));
      }
    }
    if (reported > 20) console.log('  ... ' + (reported - 20) + ' more lines in ' + file);
  }
  console.log('TOTAL_HITS', hits);
} else if (command === 'cat') {
  const relative = arg || '';
  const file = path.join(root, relative);
  if (!file.startsWith(root + path.sep)) throw new Error('path escapes package');
  process.stdout.write(fs.readFileSync(file, 'utf8'));
} else {
  console.error('unknown command', command);
  process.exit(2);
}
