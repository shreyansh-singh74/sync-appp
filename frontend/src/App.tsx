import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Sync from "./pages/Sync";
import Shows from "./pages/Shows";
import MasterAdd from "./pages/MasterAdd";
import "./App.css";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Sync />} />
        <Route path="/shows" element={<Shows />} />
        <Route path="/master/add" element={<MasterAdd />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
