import { createRoot } from 'react-dom/client'
import Page from './app/page'
import './app/globals.css'
import './app/watch.css'
import './app/theme.css'
import './app/launchpad.css'

createRoot(document.getElementById('root')!).render(<Page />)
