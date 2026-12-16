import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { PublicStorePage } from "./pages/PublicStorePage";
import { AdminWorkspace } from "./pages/AdminWorkspace";
import { MedDiscloseAdminPage } from "./pages/MedDiscloseAdminPage";
import { SupportChatWidget } from "./components/SupportChatWidget";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/admin" element={<AdminWorkspace />} />
          <Route path="/admin/standee" element={<AdminWorkspace />} />
          <Route path="/reconmart-admin" element={<MedDiscloseAdminPage />} />
          <Route path="/meddisclose-admin" element={<MedDiscloseAdminPage />} />
          <Route
            path="/platform-admin"
            element={<Navigate to="/reconmart-admin" replace />}
          />
          <Route path="/:slug/home" element={<PublicStorePage />} />
          <Route path="/:slug" element={<Navigate to="home" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <SupportChatWidget />
      </BrowserRouter>
    </AuthProvider>
  );
}
