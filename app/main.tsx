import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DataProvider } from "./data";
import { App } from "./App";
import { PersonProvider } from "./person";
import { TicksProvider } from "./ticks";
import "./tokens.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersonProvider><TicksProvider><DataProvider><App /></DataProvider></TicksProvider></PersonProvider>
  </StrictMode>,
);
