import { defineConfig, mergeConfig } from 'vite';
import config from './vite.config.js';

export default defineConfig(env => mergeConfig(config(env), {
  build: {
    rollupOptions: { input: 'monitoring-lph.html' }
  }
}));
