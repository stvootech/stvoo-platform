const path = require('node:path');
exports.uiContent = () => path.join(__dirname, 'dist', '**', '*.js').replaceAll('\\', '/');
