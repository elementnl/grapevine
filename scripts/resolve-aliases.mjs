// Lets plain Node run scripts that import app code: maps `@/x` to src/x.ts,
// as tsconfig's paths do. `make simulate` also passes --conditions=react-server
// so `server-only` resolves to its no-op build, as it does in tests.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const url = new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url);
      return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
  },
});
