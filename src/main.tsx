import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { installCloseGuard } from "./lib/closeGuard";
import "./styles/global.css";

installCloseGuard();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
