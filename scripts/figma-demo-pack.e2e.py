from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
GENERATOR = ROOT / "scripts" / "generate-figma-demo-pack.mjs"
OUTPUT = Path(tempfile.mkdtemp(prefix="polaris-figma-demos-e2e-"))

CASES = [
    ("fe-01-ready-for-dev.html", "select-latest", "v12"),
    ("fe-02-layout-inspect.html", "toggle-sizing", "width: 100%"),
    ("fe-03-component-map.html", "variant-danger", 'tone="danger"'),
    ("fe-04-token-alias.html", "toggle-theme", "#161616"),
    ("fe-05-asset-export.html", "export-assets", "3 个素材"),
    ("fe-06-behavior-inspect.html", "inspect-overlay", "Overlay"),
    ("fe-07-annotations.html", "filter-accessibility", "2 条无障碍标注"),
    ("fe-08-mcp-context.html", "generate-context", "4 个节点"),
    ("ix-01-user-flow.html", "choose-failure", "失败路径"),
    ("ix-02-state-inventory.html", "state-error", "错误状态"),
    ("ix-03-interaction-rule.html", "apply-rule", "On click"),
    ("ix-04-overlay-scroll.html", "open-overlay", "Overlay 已打开"),
    ("ix-05-interactive-component.html", "toggle-check", "已选中"),
    ("ix-06-variables-logic.html", "add-item", "1 件商品"),
    ("ix-07-share-test.html", "add-feedback", "1 条反馈"),
    ("ix-08-motion-inspect.html", "select-keyframe", "600ms"),
]

try:
    subprocess.run(["node", str(GENERATOR), str(OUTPUT)], check=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for filename, action, expected in CASES:
            page = browser.new_page(viewport={"width": 1180, "height": 820})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto((OUTPUT / filename).as_uri(), wait_until="load")
            page.locator(f'[data-action="{action}"]').click()
            status = page.locator("#demo-status").inner_text()
            assert expected in status, f"{filename}: expected {expected!r} in {status!r}"
            metrics = page.evaluate("() => ({w: innerWidth, sw: document.documentElement.scrollWidth})")
            assert metrics["w"] == metrics["sw"], f"{filename}: horizontal overflow {metrics}"
            assert not errors, f"{filename}: page errors {errors}"
            page.close()
        browser.close()
    print(f"PASS exercised {len(CASES)} demo interactions in Chromium")
finally:
    shutil.rmtree(OUTPUT, ignore_errors=True)
