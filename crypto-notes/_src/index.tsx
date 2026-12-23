import { createRoot } from "react-dom/client";
import ReadingRoom from "./room";

if (!(location.protocol === "http:" && location.hostname === "mlcrypto.mit.edu")) {
  createRoot(document.getElementById("root")!).render(<ReadingRoom />);
}
