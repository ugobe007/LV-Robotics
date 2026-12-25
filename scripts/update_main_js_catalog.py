#!/usr/bin/env python3
"""Rebuild MASTER_HUMANOID_CATALOG in js/main.js from data/humanoid_guide_robots.json.

Source: humanoid.guide, collected by scripts/scrape_humanoid_guide.py.
A value the source does not publish is written as null. Never fill in a default,
score, safety claim, job or estimate here: the page shows null as "Not published".
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/humanoid_guide_robots.json"
TARGET = ROOT / "js/main.js"
START = "const MASTER_HUMANOID_CATALOG = "
MISSING = {"", "n/a", "na", "none", "unknown", "tbd", "-", "—", "not specified", "not disclosed"}
COUNTRY = {"USA": "US", "French": "France", "Swedish": "Sweden", "Belgian": "Belgium", "Turkish": "Turkey"}
AMOUNT = re.compile(r"(?:[~>]\s*)?\d+(?:\.\d+)?(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\+?")


def text(value):
    value = " ".join(str(value if value is not None else "").split())
    return None if value.lower() in MISSING else value


def amount(value):
    """Return the published figure or range as text, or None when there is no clear figure."""
    value = text(value)
    match = AMOUNT.match(value) if value else None
    if not match or "per arm" in value.lower():
        return None
    figure = re.sub(r"\s*(?:-|–|to)\s*", "–", re.sub(r"^([~>])\s*", r"\1", match.group(0)))
    figure = re.sub(r"(\d)\.0(?!\d)", r"\1", figure)
    return None if figure == "0" else figure


def build(robots):
    rows = []
    for robot in robots:
        country = text(robot.get("country"))
        rows.append({
            "name": text(robot.get("model")),
            "vendor": text(robot.get("oem")),
            "photo_url": text(robot.get("photo_url")),
            "product_link": text(robot.get("product_link")),
            "website": text(robot.get("website")),
            "country": COUNTRY.get(country, country),
            "status": text(robot.get("status")),
            "compute": text(robot.get("compute")),
            "markets": text(robot.get("target_markets")),
            "llm": text(robot.get("ai_llm")),
            "height_cm": amount(robot.get("height_cm")),
            "weight_kg": amount(robot.get("weight_kg")),
            "payload_kg": amount(robot.get("payload_kg")),
            "dof_overall": amount(robot.get("dof_overall")),
            "runtime_hours": amount(robot.get("runtime_hours")),
        })
    return rows


def render():
    return START + json.dumps(build(json.loads(SOURCE.read_text(encoding="utf-8"))), ensure_ascii=False, indent=1) + ";"


def main():
    script = TARGET.read_text(encoding="utf-8")
    begin = script.index(START)
    end = script.index("\n];", begin) + 3
    updated = script[:begin] + render() + script[end:]
    if "--check" in sys.argv:
        return 0 if updated == script else 1
    TARGET.write_text(updated, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
