import { defineConfig } from 'vite'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}

// The editor page. `base: './'` keeps asset URLs relative, so the built page works wherever it is
// served (agdev's /wfe/ route, a staged release). The dev and preview servers proxy api/ to a running WFE
// (WFE_ORIGIN, default the installation's WFE on this host); the Origin header is passed through
// unchanged so the service can check it. Any host name: the page is reached from other machines.
const proxy = { '/api': { target: env.WFE_ORIGIN ?? 'http://127.0.0.1:8098', changeOrigin: false } }

export default defineConfig({
  base: './',
  server: { host: '0.0.0.0', allowedHosts: true, port: 5175, strictPort: true, proxy },
  // npm run preview: a built page (dist/, or --outDir <a staged release>) against the same WFE.
  preview: { host: '0.0.0.0', allowedHosts: true, port: 4175, strictPort: true, proxy },
})
