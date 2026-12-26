import { defineConfig } from 'glyde/config'

export default defineConfig({
  title: 'Widgets',
  // Both ways, to compare them.
  web: { mirror: process.env.MIRROR === '1' },
})
