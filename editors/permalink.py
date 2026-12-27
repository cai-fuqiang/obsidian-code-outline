#!/usr/bin/env python3
"""Create a line permalink without making network requests."""
from pathlib import Path
from urllib.parse import quote
import os
import re
import subprocess
import sys


def permalink(file, first, last, remote="origin"):
    path = Path(file).resolve(strict=True)

    def git(*args):
        result = subprocess.run(["git", "-C", str(path.parent), *args],
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                env=dict(os.environ, GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL=""))
        if result.returncode:
            raise ValueError("无法读取 Git 提交、文件或远端。请检查该文件已提交且远端存在。")
        return result.stdout

    root = Path(git("rev-parse", "--show-toplevel").decode().strip()).resolve()
    rel = path.relative_to(root).as_posix()
    sha = git("rev-parse", "HEAD").decode().strip()
    if not re.fullmatch("[0-9a-f]{40}", sha):
        raise ValueError("需要 40 位 Git 提交 SHA。")
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_./-]*", remote):
        raise ValueError("无效的 Git 远端名。")
    identity = subprocess.run(["git", "-C", str(root), "config", "--local", "--get", "codeoutline.id"],
                              stdout=subprocess.PIPE, check=False)
    if identity.returncode == 1:
        origin = git("remote", "get-url", remote).decode().strip()
        repo = re.fullmatch(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?", origin)
        if not repo:
            raise ValueError("请选择指向 github.com 的远端。")
        base = "https://github.com/" + repo[1]
    else:
        name = identity.stdout.decode().strip()
        if not re.fullmatch(r"[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+", name) or any(x in (".", "..") for x in name.split("/")):
            raise ValueError("请检查 codeoutline.id。")
        base = "co-git://" + name.lower()
    committed = git("--no-replace-objects", "cat-file", "blob", sha + ":" + rel)
    if committed != path.read_bytes():
        raise ValueError("磁盘文件和 HEAD 不一致，无法保证行号准确。")
    count = committed.count(b"\n") + int(bool(committed) and not committed.endswith(b"\n"))
    if not 1 <= first <= last <= count:
        raise ValueError("所选行号超出提交中的文件范围。")
    anchor = f"#L{first}" + (f"-L{last}" if last != first else "")
    return f"{base}/blob/{sha}/{quote(rel)}{anchor}"


if __name__ == "__main__":
    try:
        print(permalink(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]),
                        sys.argv[4] if len(sys.argv) > 4 else "origin"))
    except (ValueError, OSError, IndexError) as error:
        sys.exit(str(error))
