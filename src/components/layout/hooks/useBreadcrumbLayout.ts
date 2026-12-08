import { useRef } from "react";
import type { RefObject } from "react";
import type { BreadcrumbSegment } from "@/types";

/** 主内容区区块间距（面包屑→列表、列表→README 等） */
export const contentSectionSpacing = { xs: 1.5, sm: 2.25 };

interface UseBreadcrumbLayoutOptions {
  breadcrumbSegments: BreadcrumbSegment[];
  isSmallScreen: boolean;
}

interface UseBreadcrumbLayoutReturn {
  breadcrumbsMaxItems: number;
  breadcrumbsContainerRef: RefObject<HTMLDivElement | null>;
}

/**
 * 面包屑布局 Hook
 *
 * 处理面包屑导航的响应式布局和折叠逻辑
 */
export function useBreadcrumbLayout({
  breadcrumbSegments,
  isSmallScreen,
}: UseBreadcrumbLayoutOptions): UseBreadcrumbLayoutReturn {
  const breadcrumbsContainerRef = useRef<HTMLDivElement>(null);
  const collapseThreshold = isSmallScreen ? 3 : 8;
  const breadcrumbsMaxItems =
    breadcrumbSegments.length > collapseThreshold ? collapseThreshold : 100;

  return {
    breadcrumbsMaxItems,
    breadcrumbsContainerRef,
  };
}
