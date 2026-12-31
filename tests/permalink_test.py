from pathlib import Path
import unittest
import tempfile
import sys
import subprocess

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "editors"))
from permalink import permalink
if sys.version_info >= (3, 11):
    from cargo_test import CargoTest


class LinkTest(unittest.TestCase):
    def test_selection(self):
        with tempfile.TemporaryDirectory() as folder:
            def git(*args):
                return subprocess.check_output(["git", "-C", folder, *args]).decode().strip()
            git("init", "-q")
            path = Path(folder) / "src" / "代码 (example).c"
            path.parent.mkdir()
            path.write_text("one\ntwo\nthree\n")
            git("add", "src")
            git("-c", "user.name=Demo", "-c", "user.email=demo@example.org",
                "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null",
                "commit", "-qm", "local fixture")
            git("remote", "add", "origin", "git@github.com:torvalds/linux.git")
            git("remote", "add", "upstream", "https://github.com/torvalds/linux")
            base = "https://github.com/torvalds/linux/blob/" + git("rev-parse", "HEAD") + "/src/%E4%BB%A3%E7%A0%81%20%28example%29.c"
            self.assertEqual(permalink(path, 1, 2), base+"#L1-L2")
            self.assertEqual(permalink(path, 3, 3, "upstream"), base+"#L3")
            with self.assertRaises(ValueError):
                permalink(path, 1, 4)
            git("config", "codeoutline.id", "team/core")
            self.assertEqual(permalink(path, 1, 2), base.replace("https://github.com/torvalds/linux", "co-git://team/core")+"#L1-L2")
            path.write_text("edited\n")
            with self.assertRaises(ValueError):
                permalink(path, 1, 1)


if __name__ == "__main__":
    unittest.main()
