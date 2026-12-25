"""Generate published release data and matching static HTML fallbacks."""
import html
import json
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

GAMES = ("26.1.2", "26.2", "26.3", "1.21.1")
PROJECTS = {"chisel": "GOQwOWlB", "ctm": "QWVAzrUc"}
DIST = Path(__file__).resolve().parents[1] / "dist"


def fetch_json(url):
    request = Request(url, headers={"User-Agent": "ChiselTeam-website/1.0 (https://github.com/ChiselTeam/chiselteam.github.io)"})
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def fetch_releases(project):
    query = urlencode({"loaders": json.dumps(["neoforge"]), "game_versions": json.dumps(GAMES)})
    return fetch_json(f"https://api.modrinth.com/v2/project/{project}/version?{query}")


def latest_release(versions, game):
    candidates = [
        v for v in versions
        if v.get("version_type") == "release"
        and v.get("status", "listed") == "listed"
        and game in v.get("game_versions", [])
        and "neoforge" in v.get("loaders", [])
        and any(f.get("filename", "").endswith(".jar") for f in v.get("files", []))
    ]
    if not candidates:
        raise ValueError(f"No listed NeoForge release for Minecraft {game}")
    return max(candidates, key=lambda v: v["date_published"])


def fetch_build_pin():
    # This is the source branch's development pin, not a supported minimum.
    request = Request("https://raw.githubusercontent.com/ChiselTeam/Chisel-3/26.1.2/gradle.properties",
                      headers={"User-Agent": "ChiselTeam-website/1.0"})
    with urlopen(request, timeout=30) as response:
        properties = response.read().decode("utf-8")
    match = re.search(r"^\s*neo_version\s*=\s*([^\s#]+)", properties, re.MULTILINE)
    if not match:
        raise ValueError("Missing NeoForge development pin")
    return match.group(1)


def build_versions(project_releases, build_pin):
    versions = {"minecraft": GAMES[0], "neoforge": build_pin}
    for key, releases in project_releases.items():
        for game in GAMES:
            release = latest_release(releases, game)
            versions[f"{key}_{game}"] = release["version_number"]
        versions[key] = versions[f"{key}_{GAMES[0]}"]
    return versions


VERSION_NODE = re.compile(
    r'(<(?P<tag>span|code|a)\b(?P<attrs>[^>]*\bdata-version-key="(?P<key>[^"]+)"[^>]*)>)([^<]*)(</(?P=tag)>)'
)


def render_fallbacks(source, versions):
    def replace(match):
        key = match.group("key")
        if key not in versions:
            raise ValueError(f"Unknown version key: {key}")
        attrs = match.group("attrs")
        prefix = re.search(r'data-version-prefix="([^"]*)"', attrs)
        suffix = re.search(r'data-version-suffix="([^"]*)"', attrs)
        value = (html.unescape(prefix.group(1)) if prefix else "") + versions[key] + (html.unescape(suffix.group(1)) if suffix else "")
        return match.group(1) + html.escape(value) + match.group(6)
    return VERSION_NODE.sub(replace, source)


def main():
    versions = build_versions({key: fetch_releases(project) for key, project in PROJECTS.items()}, fetch_build_pin())
    output = DIST / "assets/data/versions.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(versions, indent=2) + "\n", encoding="utf-8")
    for path in DIST.rglob("*.html"):
        source = path.read_text(encoding="utf-8")
        updated = render_fallbacks(source, versions)
        if updated != source:
            path.write_text(updated, encoding="utf-8")
    print(json.dumps(versions, indent=2))


if __name__ == "__main__":
    main()
