import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    // Only public application IDs belong in a desktop build.
    define: {
      __ONEMAIL_PUBLIC_CLIENTS__: JSON.stringify(Object.fromEntries(
        ['google','microsoft','fastmail','yahoo','aol','zoho'].map(provider =>
          [provider, process.env['ONEMAIL_' + provider.toUpperCase() + '_CLIENT_ID']?.trim() || ''])
      ))
    },
    plugins: [externalizeDepsPlugin({ exclude: ['@tencent-connect/qqbot-nodejs', '@tencent-connect/qqbot-connector'] })],
    build: {
      rollupOptions: {
        // Keep ws optional native modules inside its runtime try/catch.
        external: ['bufferutil', 'utf-8-validate'],
        input: {
          index: resolve(__dirname, 'src/main/index.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          notch: resolve(__dirname, 'src/preload/notch.ts')
        }
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html')
        }
      }
    }
  }
})
