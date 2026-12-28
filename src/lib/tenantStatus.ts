export const TENANT_STATUS_TRANSITIONS: Record<string, string[]> = {
  REGISTERED: ["ACTIVE", "DEACTIVATED"],
  ACTIVE: ["SUSPENDED", "DEACTIVATED"],
  SUSPENDED: ["ACTIVE", "DEACTIVATED"],
  DEACTIVATED: ["ACTIVE"],
};

export const TENANT_STATUS_BADGE: Record<string, string> = {
  REGISTERED: "bg-sky-100 text-sky-700",
  ACTIVE: "bg-emerald-100 text-emerald-700",
  SUSPENDED: "bg-amber-100 text-amber-700",
  DEACTIVATED: "bg-red-100 text-red-700",
};
