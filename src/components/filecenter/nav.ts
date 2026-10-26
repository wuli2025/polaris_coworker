/**
 * 文件中心的主题导航。
 * 文件夹条负责「正在看哪一层」，画廊筛选负责「格子里是哪些文件」。
 * 两者分开算，避免下钻只改了面包屑、格子还停在上一个主题。
 */
import type { FcCluster } from "../../tauri";

export interface ClusterNav {
  folderPath: number[];
  cluster: number | null;
  kind: string | null;
  lang: string | null;
  /** 筛选变了，画廊要从第一页重载。 */
  reload: boolean;
  /** 用户要看这个主题的文件，切到画廊。 */
  showGallery: boolean;
}

function hasChildren(clusters: FcCluster[], id: number): boolean {
  return clusters.some((c) => c.parent === id);
}

function isChildOf(clusters: FcCluster[], id: number, parent: number): boolean {
  return clusters.some((c) => c.id === id && c.parent === parent);
}

/**
 * 点一张主题卡片。
 * 顶层且下面还有子主题：只下钻文件夹条。当前画廊如果还筛着别的分支，清掉那个主题并重载。
 * 叶子或子主题：改成看这一类的全部文件（类型 / 语言筛选让开，数量才和卡片上的「N 个」一致）。
 */
export function drillOrSelect(nav: ClusterNav, clusters: FcCluster[], c: FcCluster): ClusterNav {
  if (c.parent === 0 && hasChildren(clusters, c.id)) {
    const cur = nav.cluster;
    const stillHere = cur === null || cur === c.id || isChildOf(clusters, cur, c.id);
    return {
      ...nav,
      folderPath: [c.id],
      cluster: stillHere ? cur : null,
      reload: !stillHere,
      showGallery: false,
    };
  }
  return selectClusterFiles(nav, c);
}

/** 「看全部 N 个」、点叶子、点分类树上的节点。 */
export function selectClusterFiles(nav: ClusterNav, c: FcCluster): ClusterNav {
  let folderPath = nav.folderPath;
  if (c.parent !== 0) folderPath = [c.parent];
  else if (folderPath[0] !== c.id) folderPath = [];
  return {
    folderPath,
    cluster: c.id,
    kind: null,
    lang: null,
    reload: true,
    showGallery: true,
  };
}

/** 回到顶层主题。类型 / 语言筛选保留；只有主题筛选真的被清掉时才重载画廊。 */
export function clearClusterNav(nav: ClusterNav): ClusterNav {
  return {
    ...nav,
    folderPath: [],
    cluster: null,
    reload: nav.cluster !== null,
    showGallery: false,
  };
}

/** 再点已选中的类型 / 语言 = 取消；点「全部」则明确清空。 */
export function toggleFilter(current: string | null, next: string | null): string | null {
  if (next === null) return null;
  return current === next ? null : next;
}

/**
 * 类型 / 语言胶囊上的数字是整库的。
 * 选中某一档时清掉主题筛选，格子数量才和胶囊上的数字一致；
 * 点「全部」只取消这一档，主题筛选留着。
 */
export function applyFacet(nav: ClusterNav, facet: "kind" | "lang", value: string | null): ClusterNav {
  const current = facet === "kind" ? nav.kind : nav.lang;
  const next = toggleFilter(current, value);
  if (next === current) return { ...nav, reload: false, showGallery: false };
  const narrow = next !== null;
  return {
    folderPath: narrow ? [] : nav.folderPath,
    cluster: narrow ? null : nav.cluster,
    kind: facet === "kind" ? next : nav.kind,
    lang: facet === "lang" ? next : nav.lang,
    reload: true,
    showGallery: false,
  };
}
