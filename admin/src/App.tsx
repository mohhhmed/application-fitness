import { Route, Routes } from 'react-router'

import HomePage from './pages/HomePage'

// Liste des pages de l'administration : une ligne <Route> par page (fichier dans src/pages/).
function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
    </Routes>
  )
}

export default App
