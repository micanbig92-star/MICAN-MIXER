
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import AdvancedStudio from "./AdvancedStudio";
import AdvancedMixer from "./AdvancedMixer";
import StudioExport from "./StudioExport";
import "./style.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(error => {
      console.error("Offline support registration failed:", error);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <>
      <App />
      <AdvancedStudio />
      <AdvancedMixer />
      <StudioExport />
    </>
  </React.StrictMode>
);
