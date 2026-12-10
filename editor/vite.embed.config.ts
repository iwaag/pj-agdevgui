import { defineConfig } from 'vite'

// The embeddable graph (src/embed/graph.ts): one ES module at dist/embed/graph.js, served as
// /wfe/embed/graph.js for other pages of the agdev origin (aghangout imports it and calls
// mountGraph). The page build empties dist/ first; this one adds to it.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist/embed',
    emptyOutDir: true,
    lib: { entry: 'src/embed/graph.ts', formats: ['es'], fileName: () => 'graph.js' },
  },
})
