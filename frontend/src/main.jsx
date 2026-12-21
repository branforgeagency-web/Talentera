import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { CompanyAuthProvider } from "./context/CompanyAuthContext.jsx";
import { ToastProvider } from "./components/Toast.jsx";
import "./styles/global.css";
import "./styles/lightTheme.css";
import "./styles/authTheme.css";
import "./styles/mobile.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <AuthProvider>
        <CompanyAuthProvider>
          <ToastProvider>
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </ToastProvider>
        </CompanyAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
