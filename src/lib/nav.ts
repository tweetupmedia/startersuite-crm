export type Tab = { key: string; label: string; href: string };

export const TABS: Record<string, Tab> = {
  home: { key: "home", label: "Home", href: "/" },
  leads: { key: "leads", label: "Leads", href: "/leads" },
  contacts: { key: "contacts", label: "Contacts", href: "/contacts" },
  accounts: { key: "accounts", label: "Accounts", href: "/accounts" },
  opportunities: { key: "opportunities", label: "Opportunities", href: "/opportunities" },
  cases: { key: "cases", label: "Cases", href: "/cases" },
  products: { key: "products", label: "Products", href: "/products" },
  priceBooks: { key: "priceBooks", label: "Price Books", href: "/price-books" },
  analytics: { key: "analytics", label: "Analytics", href: "/analytics" },
};

export type Workspace = { key: string; label: string; icon: string; tabs: (keyof typeof TABS)[] };

export const WORKSPACES: Workspace[] = [
  { key: "home", label: "Home", icon: "house", tabs: ["home", "leads", "contacts", "accounts", "opportunities", "cases", "analytics"] },
  { key: "sales", label: "Sales", icon: "trending-up", tabs: ["home", "leads", "contacts", "accounts", "opportunities", "products", "priceBooks", "analytics"] },
  { key: "service", label: "Service", icon: "life-buoy", tabs: ["home", "cases", "accounts", "contacts", "analytics"] },
  { key: "marketing", label: "Marketing", icon: "megaphone", tabs: ["home", "leads", "contacts", "accounts", "analytics"] },
  { key: "commerce", label: "Commerce", icon: "shopping-cart", tabs: ["home", "products", "priceBooks", "opportunities", "accounts", "analytics"] },
];

export const workspaceByKey = (key: string | undefined) => WORKSPACES.find((w) => w.key === key) ?? WORKSPACES[1];
