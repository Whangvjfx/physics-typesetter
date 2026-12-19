"""Run after npm run build with Python Playwright and its WebKit browser installed."""
import base64
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import perf_counter

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def generate(page, text, *, image=False):
    page.click("#btn-clear-all")
    page.fill("#ai-input", text)
    if image:
        data = page.evaluate("""() => {
          const c = document.createElement('canvas');
          c.width = 120; c.height = 1440;
          const ctx = c.getContext('2d');
          ctx.fillStyle = 'blue'; ctx.fillRect(0, 0, 120, 1440);
          ctx.fillStyle = 'red'; ctx.fillRect(0, 1400, 120, 40);
          return c.toDataURL().split(',')[1];
        }""")
        page.set_input_files("#image-upload", {
            "name": "tall.png", "mimeType": "image/png", "buffer": base64.b64decode(data)
        })
        page.wait_for_selector(".preview-chip")
    page.evaluate("window.pageRows = []")
    start = perf_counter()
    page.click("#gen-btn")
    page.wait_for_selector(".output-card img", state="attached", timeout=90000)
    rows = page.evaluate("window.pageRows")
    sizes = page.eval_on_selector_all(".output-card img", """async imgs => {
      await Promise.all(imgs.map(img => img.decode()));
      return imgs.map(img => [img.naturalWidth, img.naturalHeight]);
    }""")
    assert rows and sizes == [[1600, 2262]] * len(rows), sizes
    assert page.locator("#capture-zone > *").count() == 0
    print(len(rows), "pages", round(perf_counter() - start, 2), "s")
    return rows


def check(page):
    # Observe page membership before html2canvas releases each page.
    page.evaluate("""() => {
      new MutationObserver(records => {
        for (const record of records) for (const el of record.addedNodes) {
          if (!el.matches?.('.page-container')) continue;
          window.pageRows.push([...el.querySelectorAll('.print-row')].map(row => row.textContent));
        }
      }).observe(document.querySelector('#capture-zone'), {childList: true});
    }""")
    lines = [f"第{i:03d}行" + ("由牛顿定律得$F=ma$方向向右" if i % 4 == 0 else "重力方向竖直向下")
             for i in range(1, 99)]
    for n, counts in [(13, [13]), (14, [13, 1]), (98, [13] + [17] * 5)]:
        rows = generate(page, r"\\".join(lines[:n]))
        assert list(map(len, rows)) == counts
        assert [int(row[1:4]) for group in rows for row in group] == list(range(1, n + 1))

    # Force a multiline equation to span the nominal page boundary.
    block = r"$$\begin{aligned}a&=b\\c&=d\\e&=f\end{aligned}$$"
    rows = generate(page, r"\\".join(lines[:12] + [block] + lines[12:27]))
    assert len(rows[0]) == 12 and "a" in rows[1][0] and "f" in rows[1][0]
    assert re.findall(r"第(\d+)行", "".join(map("".join, rows))) == [f"{i:03d}" for i in range(1, 28)]

    continuous = "向心力与速度方向垂直物体做匀速圆周运动" * 70
    rows = generate(page, "<red>" + continuous + "</red>")
    assert len(rows) >= 4 and "".join(map("".join, rows)) == continuous

    rows = generate(page, r"\\".join(lines[:6]), image=True)
    assert len(rows) == 1
    # Check the actual exported JPEG. The top and bottom marks must both survive.
    assert page.eval_on_selector(".output-card img", """img => {
      const c = document.createElement('canvas');
      c.width = 800; c.height = 1131;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const pixels = ctx.getImageData(700, 0, 1, 1131).data;
      let blue = 0, red = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i+2] > 180 && pixels[i] < 70) blue++;
        if (pixels[i] > 180 && pixels[i+2] < 70) red++;
      }
      return blue > 720 && red > 15;
    }""")

    # Rendering style may change pixels but must preserve line and page ownership.
    sample = r"\\".join(lines[:14])
    assert page.locator('input[name=writing]:checked').input_value() == '0.75'
    starts = []
    for mode in ('0', '0.4', '0.75', '1', '0'):
        page.locator(f'input[name=writing][value="{mode}"]').check()
        groups = generate(page, sample)
        assert list(map(len, groups)) == [13, 1]
        assert [row[1:4] for group in groups for row in group] == [f'{i:03d}' for i in range(1, 15)]
        # Read actual ink positions rather than requiring JPEG encodings to be identical.
        starts.append(page.eval_on_selector(".output-card img", """img => {
          const c = document.createElement('canvas');
          c.width = 800; c.height = 1131;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          return Array.from({length: 13}, (_, row) => {
            const px = ctx.getImageData(60, 271 + 60 * row, 100, 36).data;
            for (let x = 0; x < 100; x++) {
              for (let y = 0; y < 36; y++) {
                if (px[4 * (y * 100 + x)] < 110) return x;
              }
            }
            throw new Error("No ink on row " + row);
          });
        }"""))
    for previous, current in zip(starts, starts[1:4]):
        assert sum(current) > sum(previous) + 12, starts
    assert max(abs(a - b) for a, b in zip(starts[0], starts[-1])) <= 2, starts
    page.reload()
    assert page.locator('input[name=writing]:checked').input_value() == '0'


if __name__ == "__main__":
    dist = Path(__file__).resolve().parent / "dist"
    assert (dist / "index.html").exists(), "Run npm run build first"
    handler = partial(QuietHandler, directory=str(dist))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = p.webkit.launch()
        try:
            page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            check(page)
        finally:
            browser.close()
            server.shutdown()
