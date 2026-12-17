import { createRoot } from "react-dom/client";
import { RemoteStage } from "@/components/output/RemoteStage";
import "@/components/output/remote-stage.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<RemoteStage />);
