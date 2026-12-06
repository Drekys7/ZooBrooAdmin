import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { SessionGate } from './components/SessionGate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionGate>{(zoo) => <App zooId={zoo.zooId} />}</SessionGate>
  </StrictMode>,
)
