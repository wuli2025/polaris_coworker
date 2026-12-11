# BP v2 物料归档

本目录用于在清理本地临时目录前，保住不可再生的商业计划书（BP）源物料。
归档分支：`archive/bp-2026-12`，未合入 `main`。

## 内容

| 文件 | 说明 |
| --- | --- |
| `Wiseed.pdf` | Wiseed 方提供的 BP 参考资料 |
| `Agent原生软件底座_BP_版_v2.pptx` | 早期版本 BP 成品 |
| `current.pptx` | 归档时的最新版 BP 成品 |
| `doc/bp内化版.txt` | BP 正文（内化版） |
| `scripts/build_v2.py` | 由数据生成 `current.pptx` 的构建脚本 |
| `scripts/build_4min_pitch.py` | 4 分钟路演版构建脚本 |
| `scripts/build_v4_core_team.py` | 核心团队页构建脚本 |
| `scripts/add_team_slide_v3.py` | 追加团队页的补丁脚本 |

## 未归档内容及原因

- `render-*/` 渲染出来的幻灯片 PNG：可由 `scripts/build_v4_core_team.py` 等脚本重新生成，不入库。
- `*-contact.jpg` 联系表缩略图：同上，属渲染衍生物。
- `venv/` Python 虚拟环境：可重建，且体积大、平台相关。
- `doc/BP.txt`：原文件为 0 字节，无内容。

## 重新生成渲染图

```bash
cd docs/archive/bp-v2
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install python-pptx pillow
python scripts/build_4min_pitch.py
```

## 备注

原素材来自仓库工作区根目录下的临时目录 `.codex-tmp-bp-v2/`（该目录未纳入版本控制，
已于归档后从本地清理）。如需追溯更早的渲染产物，请到当时的本地备份目录查找。
