import { Navigate, Route, Routes } from 'react-router-dom'
import { FlowBoardPage } from './pages/FlowBoardPage'
import './App.css'

function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={<Navigate to="/flow?id=character-design-map" replace />}
      />
      <Route path="/flow" element={<FlowBoardPage />} />
    </Routes>
  )
}

export default App
