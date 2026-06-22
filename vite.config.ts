import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/Expense-Manager2/',
  plugins: [react()],
})
