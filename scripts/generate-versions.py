"""Generate the static site's version data from upstream master branches."""

import json
from pathlib import Path
from urllib.request import urlopen


def fetch_properties(repo):
    url = f"https://raw.githubusercontent.com/ChiselTeam/{repo}/master/gradle.properties"
    with urlopen(url, timeout=30) as response:
        text = response.read().decode("utf-8")
    properties = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("#", "!")) or "=" not in line:
            continue
        key, value = line.split("=", 1)
        properties[key.strip()] = value.strip()
    return properties


def required(properties, key):
    value = properties.get(key)
    if not value:
        raise ValueError(f"Missing or empty Gradle property: {key}")
    return value


def main():
    chisel = fetch_properties("Chisel-3")
    ctm = fetch_properties("CTM")
    neoforge = required(chisel, "neo_version")
    versions = {
        "chisel": required(chisel, "mod_version"),
        "ctm": required(ctm, "mod_version"),
        "minecraft": required(chisel, "minecraft_version"),
        "neoforge": neoforge,
        "neoforgeMinimum": neoforge + "+",
    }
    output = Path(__file__).resolve().parents[1] / "dist/assets/data/versions.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(versions, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
