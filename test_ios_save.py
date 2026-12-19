"""Exercise the built UI with a simulated Capacitor bridge, including failure and resume."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect
from test_ios_pagination import QuietHandler


def check(page, platform="ios"):
    page.add_init_script("""
      window.CapacitorCustomPlatform = {name: 'PLATFORM'};
      window.sent = [];
      window.Capacitor = {
        PluginHeaders: [{name:'PhotoSaver', methods:[
          {name:'savePhoto',rtype:'promise'}, {name:'openSettings',rtype:'promise'}]}],
        nativePromise(plugin, method, args) {
          if (plugin !== 'PhotoSaver') throw new Error('Unexpected plugin');
          if (method === 'openSettings') {window.opened = true; return Promise.resolve();}
          if (method !== 'savePhoto') throw new Error('Unexpected method');
          const image = document.querySelectorAll('.output-card img')[args.page - 1];
          if (!image || args.data !== image.src) throw new Error('Unexpected image bytes');
          window.sent.push(args.page);
          return new Promise((resolve, reject) => {
            window.finish = () => resolve({success:true});
            window.fail = code => reject(Object.assign(new Error('模拟失败'), {code}));
          });
        }
      };
    """.replace("PLATFORM", platform))
    page.reload()
    btn = page.locator('#save-all')
    expect(btn).to_be_hidden()
    page.fill('#ai-input', r'\\'.join(f'第{i}行，由牛顿定律得$F=ma$' for i in range(31)))
    page.click('#gen-btn')
    expect(btn).to_be_visible(timeout=30000)
    expect(page.locator('.output-card')).to_have_count(3)
    expect(btn).to_contain_text('保存全部到相册')
    assert page.evaluate('sent') == []
    btn.click()
    expect(btn).to_be_disabled()
    expect(page.locator('#gen-btn')).to_be_disabled()
    expect(page.locator('#btn-clear-all')).to_be_disabled()
    page.evaluate("document.getElementById('save-all').click(); fail('PHOTO_DENIED')")
    expect(page.locator('#photo-settings')).to_be_visible()
    page.click('#photo-settings')
    assert page.evaluate('opened && sent.length === 1')
    btn.click()
    expect(btn).to_contain_text('1 / 3')
    page.evaluate('finish()')
    expect(btn).to_contain_text('2 / 3')
    page.evaluate("fail('SAVE_FAILED')")
    expect(page.locator('#photo-settings')).to_be_hidden()
    expect(btn).to_contain_text('继续保存剩余 2 页')
    btn.click()
    page.evaluate('finish()')
    expect(btn).to_contain_text('3 / 3')
    expect(btn).to_be_disabled()
    page.evaluate('finish()')
    expect(btn).to_contain_text('已保存 3 页')
    expect(btn).to_be_disabled()
    assert page.evaluate('sent') == [1, 1, 2, 2, 3]
    page.fill('#ai-input', '新的一页')
    page.click('#gen-btn')
    expect(btn).to_be_enabled()
    expect(btn).to_contain_text('保存全部到相册')
    btn.click()
    page.evaluate('finish()')
    expect(btn).to_contain_text('已保存 1 页')
    page.click('#btn-clear-all')
    expect(btn).to_be_hidden()
    print('PASS: save, permission denial, partial retry, duplicate prevention, regenerate, clear')


if __name__ == '__main__':
    handler = partial(QuietHandler, directory=str(Path(__file__).resolve().parent / 'dist'))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.webkit.launch()
        try:
            page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=3)
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            check(page)
            android = pw.chromium.launch(channel="chrome")
            try:
                phone = android.new_page(viewport={"width": 360, "height": 800}, device_scale_factor=2)
                phone.goto(page.url)
                check(phone, "android")
            finally:
                android.close()
        finally:
            browser.close()
            server.shutdown()
