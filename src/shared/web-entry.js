// Entry point bundled for the native macOS app (window.TMCore).
const { analyse, ALL_SUPPORTED } = require('./detect-core');
window.TMCore = { analyse, ALL_SUPPORTED };
