import importlib.util
import io
import json
import unittest
import zipfile

spec = importlib.util.spec_from_file_location('catalog', 'scripts/generate-textures.py')
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)


class CatalogTests(unittest.TestCase):
    def build(self, resources):
        memory = io.BytesIO()
        with zipfile.ZipFile(memory, 'w') as archive:
            for path, data in resources.items():
                archive.writestr('repo/src/main/resources/assets/example/' + path,
                                 json.dumps(data) if not isinstance(data, bytes) else data)
        memory.seek(0)
        with zipfile.ZipFile(memory) as archive:
            return catalog.build_project('Example', 'Example', 'main', 'commit-sha', archive)

    def test_catalog_has_blocks_not_atlases(self):
        result = self.build({
            'textures/block/stone.png': b'PNG', 'textures/block/stone-ctm.png': b'PNG',
            'models/block/stone.json': {'parent':'minecraft:block/cube_all','textures':{'all':'example:block/stone','overlay_connected':'example:block/stone-ctm'}},
            'blockstates/stone.json': {'model_location':'example:block/stone','variant':{'kind':'standard'}},
            'lang/en_us.json': {'block.example.stone':'Example Stone'},
        })
        self.assertEqual([b['id'] for b in result['blocks']], ['example:stone'])
        self.assertEqual(result['blocks'][0]['label'], 'Example Stone')
        self.assertEqual(result['blocks'][0]['preview'], ['example:block/stone'])
        self.assertIn('/commit-sha/', result['images'])

    def test_inherited_layers_and_object_texture_references(self):
        result = self.build({
            'textures/block/background.png': b'PNG', 'textures/block/foreground.png': b'PNG',
            'models/block/layered.json': {'parent':'minecraft:block/block','elements':[
                {'from':[0,0,0],'to':[16,16,16],'faces':{'south':{'texture':'#layer0'}}},
                {'from':[0,0,0],'to':[16,16,16],'faces':{'south':{'texture':'#layer1'}}}]},
            'models/block/display.json': {'parent':'example:block/layered','textures':{'layer0':'example:block/background','layer1':{'sprite':'example:block/foreground','force_translucent':True}}},
            'blockstates/display.json': {'variants':{'':{'model':'example:block/display'}}},
        })
        block=result['blocks'][0]
        self.assertEqual(len(block['layers']),2)
        self.assertEqual(block['preview'],['example:block/background','example:block/foreground'])

    def test_independent_ctm_layers_keep_overrides(self):
        result=self.build({
            'textures/block/background.png': b'PNG','textures/block/foreground.png':b'PNG',
            'models/block/display.json': {'textures':{'overlay_texture':'example:block/background'}},
            'blockstates/display.json': {'layers':[
                {'model_location':'example:block/display','variant':{'kind':'standard'}},
                {'model_location':'example:block/display','variant':{'kind':'standard'},'texture_slots':{'overlay_texture':'example:block/foreground'}}]},
        })
        layers=result['blocks'][0]['layers']
        self.assertEqual([layer['slots']['overlay_texture'] for layer in layers],['example:block/background','example:block/foreground'])

if __name__ == '__main__': unittest.main()
