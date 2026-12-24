import "@/index.css";

import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";

import { App } from "@/App";
import { TRPCProvider } from "@/lib/TRPCProvider";
import { store } from "@/store";

// StrictMode causes WebSocket reconnect loops in dev
createRoot(document.getElementById("root")!).render(
  <Provider store={store}>
    <TRPCProvider>
      <App />
    </TRPCProvider>
  </Provider>,
);
