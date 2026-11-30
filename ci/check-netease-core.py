"""Record and verify the x86_64 console core published by NetEase."""

import hashlib
import io
import os
from pathlib import Path
import re
import tarfile
from urllib.parse import urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


API = "https://router.uu.163.com/api/plugin?type=openwrt-x86_64&output=text"
CDN_HOSTS = {"uurouter.gdl.netease.com", "uurouter-19.gdl.nieapps.com"}
BASELINE_VERSION = "14.12.2"
BASELINE_SHA256 = "10b0c96cdb3012de23bfbc20ed77cc37e9c4a1eb41ffb4f85ada6103583ab569"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def download(url, limit):
    with build_opener(NoRedirect).open(
        Request(url, headers={"Accept": "text/plain"}), timeout=20
    ) as response:
        data = response.read(limit + 1)
    if not data or len(data) > limit:
        raise ValueError("Empty response or size limit exceeded")
    return data


def parse_archive_url(value):
    url = urlsplit(value)
    version = re.fullmatch(
        r"/uuplugin/openwrt-x86_64/v([0-9]+(?:\.[0-9]+)+)/uu\.tar\.gz", url.path
    )
    if url.scheme not in {"http", "https"} or url.netloc not in CDN_HOSTS or not version:
        raise ValueError("Unexpected NetEase CDN address")
    return version[1], urlunsplit(("https", url.netloc, url.path, url.query, ""))


def verify_core(url, checksum):
    archive = download(url, 32 * 1024 * 1024)
    if hashlib.md5(archive, usedforsecurity=False).hexdigest() != checksum:
        raise ValueError("MD5 differs from NetEase metadata")
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as package:
        for name in ("uuplugin", "uu.conf"):
            member = package.getmember(name)
            if not member.isfile() or member.size == 0:
                raise ValueError(f"Missing or invalid {name}")
        with package.extractfile("uuplugin") as binary:
            header = binary.read(20)
        if not header.startswith(b"\x7fELF\x02\x01") or header[18:20] != b"\x3e\x00":
            raise ValueError("Core is not a little-endian x86_64 ELF")
    return hashlib.sha256(archive).hexdigest()


def main():
    primary, checksum, mirror, *_ = download(API, 4096).decode("ascii").strip().split(",")
    if not re.fullmatch("[0-9a-f]{32}", checksum):
        raise ValueError("Invalid MD5 in NetEase metadata")
    version, url = parse_archive_url(primary)
    sources = [url]
    if mirror:
        mirror_version, mirror_url = parse_archive_url(mirror)
        if version != mirror_version:
            raise ValueError("NetEase primary and mirror versions differ")
        sources.insert(0, mirror_url)

    for source in sources:
        host = urlsplit(source).hostname
        try:
            sha256 = verify_core(source, checksum)
            break
        except (OSError, ValueError, KeyError, tarfile.TarError) as error:
            print(f"Validation failed at {host}: {type(error).__name__}")
    else:
        raise SystemExit("No NetEase CDN returned a valid x86_64 core")

    if version == BASELINE_VERSION:
        status = "与初始记录一致" if sha256 == BASELINE_SHA256 else "同版本下载包内容已变化"
    else:
        status = f"官网版本与初始记录 {BASELINE_VERSION} 不同"

    report = (
        "### 网易 UU 通用 x86_64 核心\n\n"
        f"- 官网版本：`{version}`\n"
        f"- 下载来源：`{host}`\n"
        f"- 网易 MD5：`{checksum}`（一致）\n"
        f"- SHA-256：`{sha256}`\n"
        f"- 对照结果：{status}\n"
        "- 包内结构和核心架构已检查。路由器与 PS5 兼容性需实机验证。\n"
    )
    print(report)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with Path(summary).open("a", encoding="utf-8") as output:
            output.write(report)


if __name__ == "__main__":
    main()
