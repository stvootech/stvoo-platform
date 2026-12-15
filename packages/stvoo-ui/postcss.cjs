const fs = require('node:fs');
const path = require('node:path');
// Native HTML servers must inline shared CSS before Tailwind processes @apply.
// Only these package-owned imports are expanded; arbitrary paths are not loaded.
exports.expandUiStyles = css => css.replace(/@import\s+["']@stvoo\/ui\/(styles|auth)\.css["'];/g, (_match, name) => fs.readFileSync(path.join(__dirname, name + '.css'), 'utf8'));
