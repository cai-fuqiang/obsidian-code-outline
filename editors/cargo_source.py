"""Resolve a Cargo registry source and a pinned Git tree, without network access."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
from urllib.parse import quote

try:
    import tomllib
except ImportError:
    sys.exit("Cargo 依赖归档需要 Python 3.11 或更新版本。")

MAX = 8 * 1024 * 1024


def check(ok, message):
    if not ok:
        raise ValueError(message)


def github(url):
    match = re.fullmatch(r"(?:https?://github\.com/|git@github\.com:|ssh://git@(?:github\.com|ssh\.github\.com:443)/|git://github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?", url, re.ASCII | re.I)
    if match and not set(match[1].split("/")) & {".", ".."}:
        return match[1].lower()
    return ""


def prefix(path):
    check(isinstance(path, str) and not re.search(r"[\\\x00-\x1f\x7f]", path)
          and (not path or all(p not in ("", ".", "..") for p in path.split("/"))), "无效的 crate 路径。")
    return path + "/" if path else ""


def source(file):
    home = Path(os.environ.get("CARGO_HOME") or Path.home() / ".cargo").resolve()
    registry = home / "registry"
    parts = file.relative_to((registry / "src").resolve()).parts
    check(len(parts) >= 3 and file.suffix == ".rs", "请在 Cargo registry 的 Rust 源码中执行。")
    index, package, *tail = parts
    rel = "/".join(tail)
    prefix(rel)
    base = registry / "src" / index / package
    archive = registry / "cache" / index / (package + ".crate")
    check(archive.is_file(), "缺少对应的 .crate 发布包，无法校验。可手动打开上游定义。")
    needed = {"Cargo.toml", ".cargo_vcs_info.json", rel}
    entries = {}
    with tarfile.open(archive, "r|gz") as tar:
        for item in tar:
            name = item.name.removeprefix(package + "/")
            if name not in needed or item.name != package + "/" + name:
                continue
            check(item.isreg() and item.size <= MAX and name not in entries, "发布包条目异常或过大。")
            data = tar.extractfile(item).read()
            local = base / name
            check(local.stat().st_size == len(data) and local.read_bytes() == data, "Cargo 缓存与发布包不一致：" + name)
            entries[name] = data
    check(entries.keys() == needed, "发布包缺少源码、Cargo.toml 或 .cargo_vcs_info.json。")
    pkg = tomllib.loads(entries["Cargo.toml"].decode())["package"]
    vcs = json.loads(entries[".cargo_vcs_info.json"])
    repo = github(pkg.get("repository", ""))
    sha = vcs["git"]["sha1"]
    check(repo and re.fullmatch("[0-9a-f]{40}", sha) and not vcs["git"].get("dirty"),
          "需要 GitHub 来源及干净的发布提交。")
    check(package == pkg["name"] + "-" + pkg["version"], "发布包名称或版本不匹配。")
    path = prefix(vcs.get("path_in_vcs", "")) + rel
    return dict(repo=repo, sha=sha, path=path, crate=pkg["name"], version=pkg["version"], rel=rel,
                digest=hashlib.sha256(entries[rel]).hexdigest(),
                url=f"https://github.com/{repo}/blob/{sha}/{quote(path)}")


def checkout(root, repo, sha):
    root = Path(root)
    check(root.is_absolute() and github("https://github.com/" + repo) == repo and repo
          and re.fullmatch("[0-9a-f]{40}", sha), "映射格式错误，请重新绑定。")
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="", LC_ALL="C")

    def git(*args, missing=False):
        p = subprocess.run(["git", "--no-replace-objects", "-C", str(root), *args],
                           env=env, capture_output=True, timeout=5)
        if missing and p.returncode == 1:
            return b""
        check(not p.returncode, "本地仓库缺少分析提交或文件，请检查绑定。")
        return p.stdout

    check(Path(git("rev-parse", "--show-toplevel").decode().strip()).resolve() == root.resolve(),
          "映射目录已变化。")
    fetch = [row.split()[1] for row in git("remote", "-v").decode().splitlines() if " (fetch)" in row]
    check(any(github(url) == repo for url in fetch), "GitHub 远端已变化，请重新绑定。")
    return git


def targets(rule, rel, name):
    repo, sha = rule["repo"], rule["sha"]
    git = checkout(rule["root"], repo, sha)
    check(git("cat-file", "-t", sha).strip() == b"commit", "目标不是 Git 提交。")
    folder = prefix(rule["dir"])
    manifest = git("cat-file", "blob", sha + ":" + folder + "Cargo.toml")
    check(tomllib.loads(manifest.decode())["package"]["name"] == rule["crate"], "目标 crate 包名已变化。")
    path = folder + rel
    paths = []
    if git("ls-tree", "-z", sha, "--", ":(literal)" + path):
        paths.append(path)
    if name:
        check(re.fullmatch(r"(?:r#)?\w+", name), "无效的 Rust 方法名。")
        found = git("grep", "-I", "-z", "-l", "-F", "-e", name, sha, "--",
                    ":(glob)" + folder + "**/*.rs", missing=True)
        for entry in found.decode().split("\0"):
            if not entry:
                continue
            other = entry.removeprefix(sha + ":")
            if other.startswith(folder) and other != path:
                prefix(other)
                paths.append(other)
    check(len(paths) <= 48, "候选文件超过 48 个，请手动定位上游定义。")
    files, size = [], 0
    for candidate in paths:
        spec = sha + ":" + candidate
        size += int(git("cat-file", "-s", spec))
        check(size <= MAX, "候选源码超过 8 MiB，请手动定位。")
        files.append(dict(path=candidate, same=candidate == path,
                          url=f"https://github.com/{repo}/blob/{sha}/{quote(candidate)}",
                          text=git("cat-file", "blob", spec).decode()))
    return files


def resolve(file, rules, name=None, current=False):
    info = source(Path(file).resolve(strict=True))
    matches = [r for r in rules if (r["source"], r["crate"]) == (info["repo"], info["crate"])]
    check(len(matches) < 2, "当前依赖有多个上游绑定，请检查配置。")
    if matches:
        rule = matches[0]
        if rule.get("sourceRoot"):
            git = checkout(rule["sourceRoot"], info["repo"], info["sha"])
            if git("rev-parse", "--verify", "--quiet", info["sha"] + "^{commit}", missing=True):
                blob = git("cat-file", "blob", info["sha"] + ":" + info["path"])
                check(hashlib.sha256(blob).hexdigest() == info["digest"], "发布包与原仓库提交内容不同，请手动核对。")
                info["verified"] = True
        if current:
            return info
        try:
            info["files"] = targets(rule, info["rel"], name)
            info["target"] = rule["repo"] + "@" + rule["sha"][:12]
        except (ValueError, OSError, KeyError, subprocess.TimeoutExpired) as error:
            info["problem"] = str(error)
    return info


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        print(json.dumps(resolve(request["file"], request["rules"], request.get("name"), request.get("current")), ensure_ascii=False))
    except (ValueError, OSError, KeyError, IndexError, TypeError, AttributeError, tarfile.TarError) as error:
        sys.exit("Cargo 源码校验失败：" + str(error))
