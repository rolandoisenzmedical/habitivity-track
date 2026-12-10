import { defineConfig } from 'vite'

export default defineConfig({
  base: process.env.HABITIVITY_BASE || '/',
  define: {
    'import.meta.env.VITE_APP_BUILD': JSON.stringify(process.env.GITHUB_SHA
      ? process.env.GITHUB_SHA.slice(0, 7) + '.' + process.env.GITHUB_RUN_NUMBER + '.' + process.env.GITHUB_RUN_ATTEMPT
      : 'local-' + Date.now().toString(36)),
  },
})
