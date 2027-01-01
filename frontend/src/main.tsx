import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/funnel-display'
import '@fontsource-variable/funnel-sans'
import './look/base.css'
import './look/app.css'
import './look/front.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
