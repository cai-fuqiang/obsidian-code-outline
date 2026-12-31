import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "editors"))
from cargo_source import resolve

SOURCE = """impl Vm {
    pub fn get(&self) {
        old();
        second();
        third();
    }
    pub fn run(&self) {}
    pub fn moved(&self) {}
}
impl A for Vm { fn run(&self) {} }
impl B for Vm { fn run(&self) {} }
impl Vm { fn one() {} fn two() {} }
"""
TARGET = """// header

impl Vm {
    pub fn get(&self) {
        new();
        second();
        third();
    }
    pub unsafe fn run(&mut self) {}
}
impl B for Vm { fn run(&self) {} }
impl A for Vm { fn run(&self) {} }
impl Vm { fn one() {} fn two() {} }
"""


# Same declarations at different offsets. The method body above and the
# changed fields below prevent the whole-file fast path from masking errors.
ITEMS = """/// A builder.
#[derive(Debug)]
pub struct Builder<B = ()> {
    bitmap: B,
}
pub enum Error { Bad, Failed(u8) }
pub trait Reader {
    type Output;
    const SIZE: usize;
    fn read(&self) -> Self::Output;
    fn ready(&self) -> bool { true }
}
pub type Result<T> = core::result::Result<T, Error>;
pub const LIMIT: usize = 42;
pub static COUNT: usize = 0;
pub union Word { val: u32 }
macro_rules! word { () => { 1 } }
pub struct Marker;
pub struct Pair(u8, u8);
impl Reader for Vm {
    type Output = u8;
    const SIZE: usize = 1;
}
pub struct Changed { field: u8 }
#[cfg(unix)]
pub struct Platform;
pub type Shared = u8;
pub const Shared: u32 = 1;
pub trait Other {
    type Output;
    fn ready(&self) -> bool { false }
}
pub struct Ambiguous;
#[cfg(target_os = "linux")]
pub struct Scoped;
"""
SOURCE += ITEMS
TARGET += (ITEMS.replace("field: u8", "field: u16")
           .replace("cfg(unix)", "cfg(windows)")
           .replace("pub type Shared = u8;\npub const Shared: u32 = 1;",
                    "pub const Shared: u32 = 1;\npub type Shared = u8;")
           .replace("bool { false }", "bool { true }")
           .replace("pub struct Scoped;", 'pub struct Scoped;\n#[cfg(target_os = "macos")]\npub struct Scoped;')
           .replace("pub struct Ambiguous;", "#[cfg(unix)]\npub struct Ambiguous;\n#[cfg(windows)]\npub struct Ambiguous;"))


class CargoTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="co cargo ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        env = patch.dict(os.environ, CARGO_HOME=str(self.home))
        env.start()
        self.addCleanup(env.stop)
        self.pkg = "test-api-1.0.0"
        self.base = self.home / "registry/src/mirror" / self.pkg
        self.archive = self.home / "registry/cache/mirror" / (self.pkg + ".crate")
        self.archive.parent.mkdir(parents=True)
        self.file = self.base / "src/lib.rs"
        self.pack()
        self.repo = self.home / "work tree"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("remote", "add", "origin", "git@example.org:private/team")
        self.git("remote", "add", "upstream", "git@github.com:team/mono.git")
        (self.repo / "api/src").mkdir(parents=True)
        (self.repo / "api/Cargo.toml").write_text('[package]\nname = "test-api"\n')
        (self.repo / "api/src/lib.rs").write_text(TARGET)
        (self.repo / "api/src/moved.rs").write_text("impl Vm {\n    pub fn moved(&self) {}\n}\n")
        self.git("add", ".")
        self.git("commit", "-qm", "pinned")
        self.pin = self.git("rev-parse", "HEAD")
        (self.repo / "api/src/lib.rs").write_text("// new version\n")
        self.git("commit", "-qam", "new head")
        self.rule = dict(crate="test-api", source="old/api", repo="team/mono", dir="api",
                         root=str(self.repo), sha=self.pin)

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.repo), "-c", "user.name=Test",
            "-c", "user.email=test@example.org", "-c", "core.hooksPath=/dev/null",
            "-c", "commit.gpgsign=false", *args], text=True).strip()

    def pack(self, path="old/api", dirty=False, sha="a"*40):
        vcs = dict(git={"sha1": sha, "dirty": dirty}, path_in_vcs=path)
        meta = '[package]\nname="test-api"\nversion="1.0.0"\nrepository="https://github.com/old/api.git"\n'
        with tarfile.open(self.archive, "w:gz") as tar:
            for name, data in [("src/lib.rs", SOURCE), ("Cargo.toml", meta), (".cargo_vcs_info.json", json.dumps(vcs))]:
                file = self.base / name
                file.parent.mkdir(exist_ok=True, parents=True)
                file.write_text(data)
                item = tarfile.TarInfo(self.pkg + "/" + name)
                item.size = len(data.encode())
                tar.addfile(item, io.BytesIO(data.encode()))

    def test_pinned_monorepo(self):
        actual = resolve(self.file, [self.rule])
        self.assertTrue(actual["url"].endswith("/old/api/src/lib.rs"))
        self.assertEqual(actual["files"][0]["text"], TARGET)
        self.assertEqual(resolve(self.file, [self.rule], "moved")["files"][-1]["path"], "api/src/moved.rs")
        self.assertNotIn("files", resolve(self.file, [dict(self.rule, source="other/api")]))
        with self.assertRaises(ValueError):
            resolve(self.file, [self.rule, self.rule])
        for rule in [dict(self.rule, dir="../api"), dict(self.rule, sha="b"*40), dict(self.rule, repo="fake/mono")]:
            self.assertIn("problem", resolve(self.file, [rule]))

    def test_bound_source(self):
        self.git("remote", "add", "previous", "https://github.com/old/api")
        rule = dict(self.rule, sourceRoot=str(self.repo))
        self.assertNotIn("verified", resolve(self.file, [rule], current=True))
        location = self.repo / "old/api/src/lib.rs"
        location.parent.mkdir(parents=True)
        location.write_text(SOURCE)
        self.git("add", "old")
        self.git("commit", "-qm", "original")
        self.pack(sha=self.git("rev-parse", "HEAD"))
        self.assertTrue(resolve(self.file, [rule], current=True)["verified"])
        location.write_text("different")
        self.git("commit", "-qam", "inconsistent")
        self.pack(sha=self.git("rev-parse", "HEAD"))
        with self.assertRaisesRegex(ValueError, "原仓库"):
            resolve(self.file, [rule])

    def test_invalid_package(self):
        for path, dirty in [("../x", False), ("", True)]:
            self.pack(path, dirty)
            with self.assertRaises(ValueError):
                resolve(self.file, [])
        self.pack()
        self.file.write_text("tampered")
        with self.assertRaises(ValueError):
            resolve(self.file, [])
        self.archive.unlink()
        with self.assertRaises(ValueError):
            resolve(self.file, [])

    @unittest.skipUnless(shutil.which("nvim"), "Neovim not installed")
    def test_editor(self):
        version = subprocess.check_output(["nvim", "--version"], text=True).splitlines()[0]
        if tuple(map(int, version.split("v")[1].split(".")[:2])) < (0, 10):
            self.skipTest("Neovim 0.10+ required")
        (self.home / "rust-upstream.json").write_text(json.dumps({"format": 1, "rules": [self.rule]}))
        (self.home / "index.json").write_text('{"format":1,"files":{}}')
        subprocess.run(["nvim", "--headless", "-u", "NONE", "-i", "NONE", "-n", "-l", "tests/nvim_cargo.lua"],
                       cwd=ROOT, env=dict(os.environ, PIN=self.pin), timeout=40, check=True)
