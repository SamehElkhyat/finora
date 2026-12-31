/** Resolves './x.js' to x.ts inside this project and leaves dependencies alone. */
module.exports = (request, options) => {
  if (/^\.{1,2}\/.*\.js$/.test(request) && !options.basedir.includes('node_modules')) {
    try {
      return options.defaultResolver(request.replace(/\.js$/, '.ts'), options);
    } catch {
      // Not a TypeScript source file; fall through to the default lookup.
    }
  }
  return options.defaultResolver(request, options);
};
