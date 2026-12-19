import type { Product } from "../lib/catalog";
import { SiteProvider } from "../components/star/context";
import { Header, Footer } from "../components/star/shell";
import { AdminPanel } from "../components/star/admin";
import NotFound from "../app/not-found";
import {
  HomePage, CatalogPage, ProductPage, SolutionsPage, SolutionPage,
  SupplyPage, AboutPage, ContactsPage, PrivacyPage, solutions
} from "../components/star/pages";

export type PageData = { path: string; items?: Product[]; usesCrm?: boolean };
export const titles: Record<string,string> = {
  "/":"Оборудование для ЦОД и серверных", "/catalog":"Каталог оборудования для ЦОД",
  "/solutions":"Решения", "/supply":"Поставки", "/about":"О компании",
  "/contacts":"Контакты", "/admin":"Управление", "/privacy":"Данные заявки",
  ...Object.fromEntries(solutions.map(s => ["/solutions/"+s.id,s.title])),
};

export function Site({path,items,usesCrm}: PageData) {
  function page() {
    switch (path) {
      case "/": return <HomePage/>;
      case "/catalog": return <CatalogPage items={items || []}/>;
      case "/solutions": return <SolutionsPage/>;
      case "/supply": return <SupplyPage/>;
      case "/about": return <AboutPage/>;
      case "/contacts": return <ContactsPage/>;
      case "/privacy": return <PrivacyPage usesCrm={usesCrm}/>;
      case "/admin": return <AdminPanel spaceweb/>;
    }
    const solution=solutions.find(s=>path==="/solutions/"+s.id);
    if(solution) return <SolutionPage solution={solution}/>;
    if(items?.length===1 && path==="/catalog/"+items[0].id) return <ProductPage product={items[0]}/>;
    return <NotFound/>;
  }
  return <SiteProvider>
    <a className="skip-link" href="#main">Перейти к содержимому</a>
    <Header/>{page()}<Footer/>
  </SiteProvider>;
}
