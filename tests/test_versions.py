import importlib.util
import unittest

spec = importlib.util.spec_from_file_location("versions", "scripts/generate-versions.py")
versions = importlib.util.module_from_spec(spec)
spec.loader.exec_module(versions)


def release(number, game, published, **overrides):
    return {
        "version_number": number,
        "version_type": "release",
        "status": "listed",
        "game_versions": [game],
        "loaders": ["neoforge"],
        "files": [{"filename": f"mod-{number}.jar"}],
        "date_published": published,
        **overrides,
    }


class VersionTests(unittest.TestCase):
    def test_select_exact_game_loader_and_release(self):
        entries = [
            release("26.1.2.1", "26.1.2", "2026-01-01"),
            release("26.1.2.2", "26.1.2", "2026-02-01"),
            release("beta", "26.1.2", "2026-03-01", version_type="beta"),
            release("fabric", "26.1.2", "2026-03-02", loaders=["fabric"]),
            release("other", "26.2", "2026-03-03"),
            release("hidden", "26.1.2", "2026-03-04", status="unlisted"),
        ]
        self.assertEqual(versions.latest_release(entries, "26.1.2")["version_number"], "26.1.2.2")
        self.assertEqual(versions.latest_release(entries, "26.2")["version_number"], "other")
        with self.assertRaises(ValueError):
            versions.latest_release(entries, "1.21.1")

    def test_all_games_and_no_inferred_minimum(self):
        entries = [release(game + ".7", game, "2026-12-24") for game in versions.GAMES]
        result = versions.build_versions({"chisel": entries, "ctm": entries}, "26.1.2.122")
        self.assertEqual(result["chisel"], "26.1.2.7")
        self.assertEqual(result["chisel_1.21.1"], "1.21.1.7")
        self.assertEqual(result["ctm_26.3"], "26.3.7")
        self.assertEqual(result["neoforge"], "26.1.2.122")
        self.assertNotIn("neoforgeMinimum", result)

    def test_static_fallback_same_as_generated_data(self):
        source = '<span data-version-key="chisel" data-version-prefix="Chisel ">old</span> <code data-version-key="ctm_26.3">old</code>'
        result = versions.render_fallbacks(source, {"chisel": "26.1.2.23", "ctm_26.3": "26.3.0.2"})
        self.assertIn(">Chisel 26.1.2.23</span>", result)
        self.assertIn(">26.3.0.2</code>", result)
        with self.assertRaises(ValueError):
            versions.render_fallbacks(source, {"chisel": "26.1.2.23"})


if __name__ == "__main__":
    unittest.main()
