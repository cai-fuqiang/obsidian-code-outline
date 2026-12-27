"""Exercise classic Vim's URI bridge without launching the user's Obsidian."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from urllib.parse import parse_qs, urlsplit


@unittest.skipUnless(shutil.which("vim"), "classic Vim required")
class VimArchiveTest(unittest.TestCase):
    def test_record_range(self):
        script = Path(__file__).resolve().parents[1] / "editors/code-outline.vim"
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args):
                return subprocess.check_output(["git", "-C", directory, *args]).decode().strip()

            git("init", "-q")
            (root / "demo.c").write_text("one\ntwo\nthree\n")
            (root / "other.c").write_text("int f(void);\n.lookup = f,\n")
            git("add", "demo.c", "other.c")
            git("-c", "user.name=Demo", "-c", "user.email=test@example.org",
                "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null",
                "commit", "-qm", "fixture")
            git("remote", "add", "origin", "git@github.com:test/demo.git")
            for name in ("open", "xdg-open"):
                opener = root / name
                opener.write_text('#!/bin/sh\nprintf "%s" "$1" > "$CO_URI"\n')
                opener.chmod(0o700)
            env = dict(os.environ, PATH=directory + os.pathsep + os.environ["PATH"],
                       CO_URI=str(root / "uri"), CO_VIM=str(script))
            (root / "test.vim").write_text("""
set encoding=utf-8
set cpoptions+=C
let saved_cpo=&cpoptions
execute 'source ' . fnameescape($CO_VIM)
if &cpoptions!=#saved_cpo | cquit | endif
let g:code_outline_vault='笔记 & Test'
2,3CodeOutlineRecord 为什么 & retry
sleep 250m
let g:code_outline_dir=getcwd()
call writefile(['{}'],'index.json')
2CodeOutlineRelationStart
call setqflist([{'filename':'other.c','lnum':1},{'filename':'other.c','lnum':2}])
let before=[win_getid(),getpos('.'),getqflist(),getjumplist()]
CodeOutlineCandidates quickfix de
if before!=#[win_getid(),getpos('.'),getqflist(),getjumplist()] | cquit | endif
call bufload(bufnr('other.c'))
call setbufline(bufnr('other.c'),1,'dirty')
CodeOutlineCandidates quickfix de
qa!
""")
            subprocess.run(["vim", "-Nu", "NONE", "-n", "-i", "NONE", "-es",
                            "demo.c", "-S", "test.vim"], cwd=root, env=env, check=True, timeout=10)
            delivery, = root.glob("relation-*.json")
            data = json.loads(delivery.read_text())
            self.assertEqual([i["role"] for i in data["items"]], ["definition", "evidence"])
            self.assertTrue(data["items"][1]["url"].endswith("other.c#L2"))
            uri = urlsplit((root / "uri").read_text())
            self.assertEqual((uri.scheme, uri.netloc), ("obsidian", "code-outline"))
            self.assertEqual(parse_qs(uri.query), {
                "vault": ["笔记 & Test"], "note": ["为什么 & retry"], "mode": ["record"],
                "url": ["https://github.com/test/demo/blob/" + git("rev-parse", "HEAD") + "/demo.c#L2-L3"]
            })


if __name__ == "__main__":
    unittest.main()
