// Node 22.18+ strips TS types. The Vite app uses extensionless relative imports.
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { extname } from 'node:path'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !extname(specifier) && context.parentURL) {
      const ts = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(ts)) return next(ts.href, context)
    }
    return next(specifier, context)
  },
})
