import React, { useState, useEffect, useRef } from "react";
import { GitHub } from "@/services/github";
import { logger } from "@/utils/logging/logger";
import { getBranchFromUrl } from "@/utils/routing/urlManager";
import type { BranchManagementState } from "./types";

const DEFAULT_BRANCH = GitHub.Branch.getDefaultBranchName();

const mergeBranchNames = (
  prev: string[],
  branchesToMerge: string[],
  activeBranch: string,
): string[] => {
  const branchSet = new Set(prev);
  branchesToMerge.forEach((name) => {
    const trimmed = name.trim();
    if (trimmed.length > 0) {
      branchSet.add(trimmed);
    }
  });
  branchSet.add(DEFAULT_BRANCH);
  branchSet.add(activeBranch);

  const branchArray = Array.from(branchSet);
  // 按字母顺序排序
  branchArray.sort((a, b) => a.localeCompare(b, "zh-CN"));
  // 默认分支排在最前面
  branchArray.sort((a, b) => {
    if (a === DEFAULT_BRANCH) {
      return -1;
    }
    if (b === DEFAULT_BRANCH) {
      return 1;
    }
    return 0;
  });
  return branchArray;
};

/**
 * 分支管理 Hook
 *
 * 管理 GitHub 仓库的分支列表、当前分支和分支切换
 *
 * @returns 分支管理状态和操作函数
 */
export function useBranchManagement(): BranchManagementState {
  const [currentBranch, setCurrentBranchState] = useState<string>(() => {
    const branchFromUrl = getBranchFromUrl().trim();
    if (branchFromUrl.length > 0) {
      GitHub.Branch.setCurrentBranch(branchFromUrl);
      return branchFromUrl;
    }
    return GitHub.Branch.getCurrentBranch();
  });

  const [branches, setBranches] = useState<string[]>(() => {
    const initial = GitHub.Branch.getCurrentBranch();
    return Array.from(new Set([DEFAULT_BRANCH, initial]));
  });

  const [branchLoading, setBranchLoading] = useState<boolean>(true);

  const currentBranchRef = useRef<string>(currentBranch);

  useEffect(() => {
    currentBranchRef.current = currentBranch;
  }, [currentBranch]);

  const mergeBranchList = React.useCallback((branchesToMerge: string[]) => {
    setBranches((prev) => mergeBranchNames(prev, branchesToMerge, currentBranchRef.current));
  }, []);

  const refreshBranches = React.useCallback(async () => {
    setBranchLoading(true);
    try {
      const fetchedBranches = await GitHub.Branch.getBranches();
      mergeBranchList(fetchedBranches);
    } catch (error) {
      logger.error("获取分支列表失败:", error);
    } finally {
      setBranchLoading(false);
    }
  }, [mergeBranchList]);

  // 初始加载分支列表
  useEffect(() => {
    let cancelled = false;

    const loadInitialBranches = async (): Promise<void> => {
      try {
        const fetchedBranches = await GitHub.Branch.getBranches();
        if (!cancelled) {
          mergeBranchList(fetchedBranches);
        }
      } catch (error) {
        if (!cancelled) {
          logger.error("获取分支列表失败:", error);
        }
      } finally {
        if (!cancelled) {
          setBranchLoading(false);
        }
      }
    };

    void loadInitialBranches();

    return () => {
      cancelled = true;
    };
  }, [mergeBranchList]);

  const applyBranchState = React.useCallback(
    (branchName: string): string => {
      const trimmed = branchName.trim();
      const target = trimmed.length > 0 ? trimmed : DEFAULT_BRANCH;

      if (currentBranchRef.current === target) {
        return target;
      }

      GitHub.Branch.setCurrentBranch(target);
      currentBranchRef.current = target;
      setCurrentBranchState(target);
      mergeBranchList([target]);

      return target;
    },
    [mergeBranchList],
  );

  const setCurrentBranch = React.useCallback(
    (branchName: string): void => {
      const trimmed = branchName.trim();
      const targetBranch = trimmed.length > 0 ? trimmed : DEFAULT_BRANCH;

      if (targetBranch === currentBranchRef.current) {
        logger.debug(`分支未变更，忽略：${targetBranch}`);
        return;
      }

      logger.info(`切换分支: ${currentBranchRef.current} -> ${targetBranch}`);
      applyBranchState(targetBranch);
    },
    [applyBranchState],
  );

  // 监听 popstate 事件中的分支变化
  useEffect(() => {
    const handlePopState = (): void => {
      const branchCandidate = getBranchFromUrl().trim();

      if (branchCandidate.length > 0) {
        if (branchCandidate !== currentBranchRef.current) {
          logger.debug(`历史导航事件，应用分支: ${branchCandidate}`);
          applyBranchState(branchCandidate);
        }
      } else if (currentBranchRef.current !== DEFAULT_BRANCH) {
        logger.debug("历史导航事件，无分支信息，回退到默认分支");
        applyBranchState(DEFAULT_BRANCH);
      }
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [applyBranchState]);

  return {
    currentBranch,
    branches,
    branchLoading,
    setCurrentBranch,
    refreshBranches,
  };
}
