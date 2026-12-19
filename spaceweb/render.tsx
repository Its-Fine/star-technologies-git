import { renderToStaticMarkup } from "react-dom/server";
import { Site, titles } from "./app";
import { products, categories } from "../lib/catalog";
import { siteConfig } from "../config/site";
export const initial = {
  products, categories, titles, description: siteConfig.description,
  html: Object.fromEntries([...Object.keys(titles).filter(p=>p!=="/catalog"),"/404"].map(
    path=>[path,renderToStaticMarkup(<Site path={path}/>)])),
  privacyCrm: renderToStaticMarkup(<Site path="/privacy" usesCrm/>)
};
