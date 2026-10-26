import { describe, expect, it } from "vitest";
import type { FcCluster } from "../../tauri";
import { applyFacet, clearClusterNav, drillOrSelect, selectClusterFiles, toggleFilter, type ClusterNav } from "./nav";

const clusters: FcCluster[] = [
  { id: 1, label: "工作", color: "#111", keywords: "", size: 10, parent: 0 },
  { id: 2, label: "合同", color: "#222", keywords: "", size: 4, parent: 1 },
  { id: 3, label: "照片", color: "#333", keywords: "", size: 6, parent: 0 },
];

function nav(partial: Partial<ClusterNav> = {}): ClusterNav {
  return {
    folderPath: [],
    cluster: null,
    kind: null,
    lang: null,
    reload: false,
    showGallery: false,
    ...partial,
  };
}

describe("文件中心主题导航", () => {
  it("下钻父主题时，清掉另一支的筛选并重载，类型筛选留着", () => {
    const next = drillOrSelect(nav({ cluster: 3, kind: "image" }), clusters, clusters[0]);
    expect(next.folderPath).toEqual([1]);
    expect(next.cluster).toBeNull();
    expect(next.kind).toBe("image");
    expect(next.reload).toBe(true);
    expect(next.showGallery).toBe(false);
  });

  it("下钻时如果画廊已经停在它的子主题上，不打断", () => {
    const next = drillOrSelect(nav({ cluster: 2, kind: "doc" }), clusters, clusters[0]);
    expect(next.folderPath).toEqual([1]);
    expect(next.cluster).toBe(2);
    expect(next.kind).toBe("doc");
    expect(next.reload).toBe(false);
  });

  it("点叶子是看这一类的全部文件，并切到画廊", () => {
    const next = drillOrSelect(nav({ kind: "image", lang: "中文", folderPath: [1] }), clusters, clusters[2]);
    expect(next.cluster).toBe(3);
    expect(next.kind).toBeNull();
    expect(next.lang).toBeNull();
    expect(next.folderPath).toEqual([]);
    expect(next.showGallery).toBe(true);
    expect(next.reload).toBe(true);
  });

  it("点子主题时文件夹条留在父层", () => {
    const next = selectClusterFiles(nav(), clusters[1]);
    expect(next.folderPath).toEqual([1]);
    expect(next.cluster).toBe(2);
    expect(next.showGallery).toBe(true);
  });

  it("看全部时留在当前父层，并放开类型和语言", () => {
    const next = selectClusterFiles(nav({ folderPath: [1], kind: "video", lang: "英文" }), clusters[0]);
    expect(next.folderPath).toEqual([1]);
    expect(next.cluster).toBe(1);
    expect(next.kind).toBeNull();
    expect(next.lang).toBeNull();
  });

  it("回顶层只在主题筛选还在时重载", () => {
    expect(clearClusterNav(nav({ folderPath: [1], cluster: 2 })).reload).toBe(true);
    expect(clearClusterNav(nav({ folderPath: [1] }))).toMatchObject({
      folderPath: [],
      cluster: null,
      reload: false,
    });
  });

  it("再点同一个类型会取消，点全部则清空", () => {
    expect(toggleFilter("image", "image")).toBeNull();
    expect(toggleFilter("image", "doc")).toBe("doc");
    expect(toggleFilter("image", null)).toBeNull();
    expect(toggleFilter(null, null)).toBeNull();
  });

  it("选类型时退出当前主题，点全部类型则留在主题里", () => {
    const narrowed = applyFacet(nav({ folderPath: [1], cluster: 2, kind: null }), "kind", "image");
    expect(narrowed).toMatchObject({ folderPath: [], cluster: null, kind: "image", reload: true });
    const cleared = applyFacet(nav({ folderPath: [1], cluster: 2, kind: "image" }), "kind", null);
    expect(cleared).toMatchObject({ folderPath: [1], cluster: 2, kind: null, reload: true });
    const same = applyFacet(nav({ kind: "image", cluster: 3 }), "kind", "image");
    expect(same.kind).toBeNull();
    expect(same.cluster).toBe(3);
    expect(same.reload).toBe(true);
  });
});
