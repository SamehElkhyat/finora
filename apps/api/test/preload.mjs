// @nestjs/throttler and nestjs-pino are CommonJS and require() the ESM-only Nest packages. Loading
// those first keeps Jest from seeing the require as part of an unfinished import cycle.
await import('@nestjs/common');
await import('@nestjs/core');
