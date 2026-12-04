import { useQuery } from "@tanstack/react-query";
import { api, type AccessState as ApiAccessState } from "@/lib/api";

export interface AccessState extends Omit<ApiAccessState, "trialEndsAt"> {
  userId: string;
  email: string | null;
  isAdmin: boolean;
  subscribed: boolean;
  trialEndsAt: Date | null;
  hasAccess: boolean;
  trialDaysLeft: number;
}

export function useAccess() {
  return useQuery<AccessState | null>({
    queryKey: ["access"],
    queryFn: async () => {
      const access = await api.me().catch(() => null);
      if (!access) return null;
      return {
        ...access,
        trialEndsAt: access.trialEndsAt ? new Date(access.trialEndsAt) : null,
      };
    },
  });
}
