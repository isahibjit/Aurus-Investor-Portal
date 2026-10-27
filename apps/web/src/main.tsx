import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App.tsx'
import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider, useTheme } from './contexts/ThemeContext'

const queryClient = new QueryClient()

const RootApp = () => {
  const { theme } = useTheme()
  const appearance = theme === 'light' ? 'light' : 'dark'
  

  return (
    <>
      <BrowserRouter future={{ v7_startTransition: true }}>
        <App />
      </BrowserRouter>
      <Toaster
        position="bottom-right"
        containerStyle={{ zIndex: 3000 }}
        toastOptions={{
          style: {
            background: appearance === 'dark' ? '#1E2732' : '#FFFFFF',
            color: appearance === 'dark' ? '#E7E9EA' : '#1F2937',
            border: appearance === 'dark' ? '1px solid #2F3336' : '1px solid #E5E7EB',
          },
        }}
      />
    </>
  )
}

async function bootstrap() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { setupMocks } = await import('./mocks/handlers')
    setupMocks()
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="light" storageKey="aurus-theme">
          <RootApp />
        </ThemeProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  )
}

void bootstrap()
