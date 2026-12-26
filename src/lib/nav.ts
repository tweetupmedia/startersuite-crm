export type Tab = { key: string; label: string; href: string };

export const TABS: Record<string, Tab> = {
  home: { key: "home", label: "Home", href: "/" },
  pipeline: { key: "pipeline", label: "Pipeline", href: "/pipeline" },
  leads: { key: "leads", label: "Leads", href: "/leads" },
  campaigns: { key: "campaigns", label: "Campaigns", href: "/campaigns" },
  marketingReport: { key: "marketingReport", label: "What Converts", href: "/marketing" },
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
  { key: "home", label: "Home", icon: "house", tabs: ["home", "pipeline", "leads", "campaigns", "contacts", "accounts", "opportunities", "analytics", "marketingReport"] },
  { key: "sales", label: "Sales", icon: "trending-up", tabs: ["home", "pipeline", "leads", "contacts", "accounts", "opportunities", "products", "priceBooks", "analytics"] },
  { key: "service", label: "Service", icon: "life-buoy", tabs: ["home", "cases", "accounts", "contacts", "analytics"] },
  { key: "marketing", label: "Marketing", icon: "megaphone", tabs: ["home", "campaigns", "leads", "contacts", "marketingReport"] },
  { key: "commerce", label: "Commerce", icon: "shopping-cart", tabs: ["home", "products", "priceBooks", "opportunities", "accounts", "analytics"] },
];

export const workspaceByKey = (key: string | undefined) => WORKSPACES.find((w) => w.key === key) ?? WORKSPACES[0];
