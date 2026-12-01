import { useState, useEffect } from "react";
import { GitHub } from "@/services/github";
import { logger } from "@/utils/logging/logger";

export function useBranchManagement(
  currentBranch: string,
  defaultBranch: string,
  enabled: boolean,
) {
  const [fetchedBranches, setFetchedBranches] = useState<string[]>([]);
  const [branchLoading, setBranchLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let active = true;
    void GitHub.Branch.getBranches()
      .then((branches) => {
        if (active) {
          setFetchedBranches(branches);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          logger.error("获取分支列表失败:", error);
        }
      })
      .finally(() => {
        if (active) {
          setBranchLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [enabled]);

  const branches = [...new Set([defaultBranch, ...fetchedBranches, currentBranch])].filter(
    (branch) => branch !== "",
  );
  return { branches, branchLoading };
}
