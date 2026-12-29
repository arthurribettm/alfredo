/** Facts from the specification: environments, users and the business date. */
export const ENVIRONMENTS = [
  { name: "production", baseUrl: "http://127.0.0.1:4101" },
  { name: "staging", baseUrl: "http://127.0.0.1:4102" },
  { name: "development", baseUrl: "http://127.0.0.1:4103" },
] as const;
export type Env = { name: string; baseUrl: string };

export const PASSWORD = "harbor123";
export const TODAY = "2026-03-02";

export const PROFILES = ["admin", "sales", "warehouse", "purchasing", "finance"] as const;
export type Profile = (typeof PROFILES)[number];
export type Branch = "east" | "mid" | "crest";

export const userOf = (profile: Profile, branch: Branch = "east"): string =>
  profile === "admin" ? "admin" : `${profile}.${branch}`;
