import { defineConfig } from 'glyde/config'

export default defineConfig({
  title: 'Bare',
  // Both ways, to compare them.
  web: { mirror: process.env.MIRROR === '1' },
})
