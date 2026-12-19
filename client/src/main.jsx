import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './index.css'
import './styles/animations.css'

import App from './App.jsx'
import ThreeBackground from './animations/ThreeBackground.jsx'
import RevealMount from './animations/RevealMount.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThreeBackground />
    <App />
    <RevealMount />
  </StrictMode>,
)