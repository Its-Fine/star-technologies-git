import type { Product } from "./catalog";

export type Equipment = Product & { visible: boolean; revision: number };
export type Access = "owner" | "editor";
export type Inventory = { role: Access; items: Equipment[] };
export type AdminApi = (path: string, options?: RequestInit) => Promise<Response>;
