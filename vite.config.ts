import { defineConfig } from 'vite'

export default defineConfig({ base: process.env.HABITIVITY_BASE || '/' })
