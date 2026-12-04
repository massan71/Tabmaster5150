'use strict';
// Electron wrapper around the shared format detection.
const { analyse, ALL_SUPPORTED, UNSUPPORTED } = require('../shared/detect-core');
module.exports = { analyse: (filePath, buf) => analyse(filePath, new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)), ALL_SUPPORTED, UNSUPPORTED };
