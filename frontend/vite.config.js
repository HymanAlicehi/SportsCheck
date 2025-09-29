import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 允许通过环境变量 BASE_PATH 在构建时覆盖 base，用于 GitHub Pages
// 使用 ?? 保留空字符串的场景（用户/组织主页仓库）
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true
      }
    }
  }
})


