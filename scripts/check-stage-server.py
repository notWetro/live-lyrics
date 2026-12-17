"""Integration check for the real embedded server without Tauri/system GUI libraries.
Requires cargo, Python websockets, and `bun run stage:build`. No remote network is used.
"""
import asyncio
import json
import shutil
import socket
import subprocess
import tempfile
import tomllib
import urllib.request
import urllib.error
from pathlib import Path
import websockets

ROOT = Path(__file__).resolve().parent.parent
TOKEN = "test-pairing-token-not-a-secret-123456"

async def check():
    work = Path(tempfile.mkdtemp(prefix="stage-server-check-"))
    (work / "src").mkdir()
    deps = tomllib.loads((ROOT / "src-tauri/Cargo.toml").read_text())["dependencies"]
    lines = ['[package]', 'name="stage-server-check"', 'version="0.1.0"', 'edition="2021"', '[dependencies]']
    for name in ["axum", "tokio", "if-addrs", "serde", "serde_json"]:
        val = deps[name]
        if name == "tokio": val = {**val, "features": val["features"] + ["rt-multi-thread", "io-std", "io-util"]}
        if isinstance(val, str): lines.append(f'{name}={json.dumps(val)}')
        else: lines.append(name + "={" + ",".join(f'{k}={json.dumps(v)}' for k,v in val.items()) + "}")
    (work / "Cargo.toml").write_text("\n".join(lines))
    source = (ROOT / "scripts/stage-server-harness.rs").read_text().replace("STAGE_SERVER_SOURCE", str(ROOT / "src-tauri/src/stage_server.rs"))
    (work / "src/main.rs").write_text(source)
    subprocess.run(["cargo", "build", "--jobs", "2", "--manifest-path", str(work / "Cargo.toml")], check=True)
    shutil.copytree(ROOT / "dist/stage-client", work / "served/stage-client")
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
    proc = await asyncio.create_subprocess_exec(str(work / "target/debug/stage-server-check"), str(work / "served"), str(port), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
    async def cmd(text):
        proc.stdin.write((text + "\n").encode()); await proc.stdin.drain()
        return json.loads(await asyncio.wait_for(proc.stdout.readline(), 10))
    def http(path):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}") as r: return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e: return e.code, e.read(), dict(e.headers)
    try:
        status = json.loads(await asyncio.wait_for(proc.stdout.readline(), 10)); assert status["running"]
        code, html, headers = await asyncio.to_thread(http, "/remote/stage")
        assert code == 200 and b"/stage-client/assets/" in html and headers["cache-control"] == "no-store"
        for asset in (work / "served/stage-client/assets").iterdir():
            code, body, _ = await asyncio.to_thread(http, "/stage-client/assets/" + asset.name)
            assert code == 200 and body == asset.read_bytes()
        for path in ["/settings", "/library", "/index.html", "/unknown.js", "/stage-client/assets/missing.js"]:
            assert (await asyncio.to_thread(http, path))[0] == 404
        print("ok: standalone offline HTML/fonts/assets served; control pages are not exposed")
        ws_url = f"ws://127.0.0.1:{port}/ws"
        for suffix in ["", "?token=wrong"]:
            try:
                async with websockets.connect(ws_url + suffix): raise AssertionError("Unpaired device accepted")
            except websockets.exceptions.InvalidStatus as e: assert e.response.status_code == 401
        await cmd('pub {"version":1,"title":"Cached stage"}')
        async with websockets.connect(ws_url + "?token=" + TOKEN) as a:
            assert json.loads(await a.recv())["title"] == "Cached stage"
            async with websockets.connect(ws_url + "?token=" + TOKEN) as b:
                assert json.loads(await b.recv())["title"] == "Cached stage"
                assert (await cmd("status"))["clients"] == 2
                await a.send('{"control":"goLive"}')
                await cmd('pub {"version":1,"title":"Next slide"}')
                assert json.loads(await a.recv())["title"] == "Next slide"
                assert json.loads(await b.recv())["title"] == "Next slide"
                await cmd("conflict")
                await cmd("stop")
                await asyncio.wait_for(a.wait_closed(), 10)
                await asyncio.wait_for(b.wait_closed(), 10)
        assert not (await cmd("status"))["running"]
        await cmd("start")
        async with websockets.connect(ws_url + "?token=" + TOKEN) as a:
            assert json.loads(await a.recv())["title"] == "Next slide"
        await cmd("rotate")
        try:
            async with websockets.connect(ws_url + "?token=" + TOKEN): raise AssertionError("Old pairing accepted")
        except websockets.exceptions.InvalidStatus as e: assert e.response.status_code == 401
        async with websockets.connect(ws_url + "?token=" + TOKEN + "x") as a:
            assert json.loads(await a.recv())["title"] == "Next slide"
        print("ok: pairing protection, cached frame, two devices, live updates, port conflict, stop/restart and pairing rotation")
    finally:
        proc.terminate(); await proc.wait()
        shutil.rmtree(work)

if __name__ == "__main__": asyncio.run(check())
