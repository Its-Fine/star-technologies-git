import { createRoot } from "react-dom/client";
import { Site, type PageData } from "./app";
const data: PageData = JSON.parse(document.getElementById("page-data")!.textContent!);
createRoot(document.getElementById("root")!).render(<Site {...data}/>);
