"""Build a block catalog from upstream blockstates, inherited models, and textures."""
import io
import json
import os
import re
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

PROJECTS = (("Chisel", "Chisel-3", "26.1.2"), ("CTM", "CTM", "26.1.2"))
DIRECTIONS = ("down", "up", "north", "south", "west", "east")


def resource_id(value):
    return value if ':' in value else 'minecraft:' + value


def build_project(name, repo, branch, revision, archive):
    files = {p.split('/', 1)[1]: p for p in archive.namelist() if '/' in p and not p.endswith('/')}
    resources, models, states, labels, textures = {}, {}, {}, {}, {}
    for path in sorted(files):
        match = re.match(r'src/(?:main|generated)/resources/assets/([^/]+)/(models|blockstates|textures|lang)/(.+)', path)
        if not match:
            continue
        namespace, category, relative = match.groups()
        if category == 'textures' and relative.endswith('.png'):
            metadata_path = path + '.mcmeta'
            metadata = json.loads(archive.read(files[metadata_path])) if metadata_path in files else None
            textures[f'{namespace}:{relative[:-4]}'] = {'path': path, 'name': relative, 'namespace': namespace, 'animation': metadata.get('animation') if metadata else None}
        elif relative.endswith('.json'):
            data = json.loads(archive.read(files[path]))
            identifier = f'{namespace}:{relative[:-5]}'
            if category == 'models': models[identifier] = data
            if category == 'blockstates': states[identifier] = data
            if category == 'lang' and relative == 'en_us.json': labels.update(data)
            resources[f'{category}/{identifier}'] = path

    def model(identifier, seen=()):
        identifier = resource_id(identifier)
        if identifier in seen: raise ValueError('Circular model inheritance')
        data = models.get(identifier)
        if data is None:
            short = identifier.removeprefix('minecraft:block/')
            if short in ('block',): return {}
            slots = {face: '#all' for face in DIRECTIONS}
            if short in ('cube_bottom_top', 'cube_bottom_top_inner_faces', 'cube_top'):
                slots = {face: '#top' if face == 'up' else '#bottom' if face == 'down' and short != 'cube_top' else '#side' for face in DIRECTIONS}
            elif short == 'cube_column':
                slots = {face: '#end' if face in ('up', 'down') else '#side' for face in DIRECTIONS}
            elif short == 'cube': slots = {face: '#' + face for face in DIRECTIONS}
            elif short == 'orientable':
                slots = {face: '#front' if face == 'north' else '#top' if face == 'up' else '#bottom' if face == 'down' else '#side' for face in DIRECTIONS}
            elif short != 'cube_all': raise ValueError(f'Unsupported model parent: {identifier}')
            return {'elements': [{'from': [0, 0, 0], 'to': [16, 16, 16], 'faces': {face: {'texture': slot} for face, slot in slots.items()}}]}
        parent = model(data['parent'], (*seen, identifier)) if data.get('parent') else {}
        return {**parent, **data, 'textures': {**parent.get('textures', {}), **data.get('textures', {})}}

    def resolve(value, slots, seen=()):
        if isinstance(value, dict): value = value.get('sprite')
        if not value: return None
        if value.startswith('#'):
            if value in seen: raise ValueError('Circular texture reference')
            return resolve(slots.get(value[1:]), slots, (*seen, value))
        identifier = resource_id(value)
        return identifier if identifier in textures else None

    def normalize(definition, block_id):
        if 'layers' in definition:
            return [layer for child in definition['layers'] for layer in normalize(child, block_id)]
        if definition.get('model_location'):
            data = model(definition['model_location'])
            slots = {**data.get('textures', {}), **definition.get('texture_slots', {})}
            resolved = {slot: resolve(value, slots) for slot, value in slots.items()}
            return [{
                'kind': definition.get('variant', {}).get('kind', 'standard'),
                'slots': {key: value for key, value in resolved.items() if value},
                'connectedFaces': definition.get('connected_faces', ['all']),
                'overlayAllFaces': definition.get('render_overlay_on_all_faces', False),
                'shade': definition.get('shade', True),
                'baseEmissivity': definition.get('base_emissivity', 0),
                'emissivity': definition.get('emissivity', 0),
                'connectsTo': definition.get('connects_to'),
                'overlays': definition.get('overlays', []),
            }]
        variants = definition.get('variants', {})
        if not variants: raise ValueError('Not a base cube block')
        selected = '' if '' in variants else next((k for k in variants if 'axis=y' in k), next(iter(variants)))
        variant = variants[selected]
        if isinstance(variant, list): variant = variant[0]
        if 'model_location' in variant or 'layers' in variant: return normalize(variant, block_id)
        if not isinstance(variant.get('model'), str): raise ValueError('Unsupported variant')
        data = model(variant['model'])
        slots = data.get('textures', {})
        layers = []
        for element in data.get('elements', []):
            if element.get('from') != [0, 0, 0] or element.get('to') != [16, 16, 16] or element.get('rotation'):
                raise ValueError('Not a base cube block')
            faces = {}
            for face, info in element.get('faces', {}).items():
                texture = resolve(info['texture'], slots)
                if texture: faces[face] = {**info, 'texture': texture}
            if faces:
                layers.append({'kind': 'plain', 'faces': faces, 'slots': {}, 'shade': element.get('shade', True), 'emissivity': element.get('light_emission', 0)})
        if not layers: raise ValueError('No renderable cube faces')
        return layers

    blocks = []
    for identifier, state in sorted(states.items()):
        try:
            layers = normalize(state, identifier)
        except ValueError:
            continue
        preview = []
        for layer in layers:
            if layer['kind'] == 'plain':
                face = layer['faces'].get('south') or next(iter(layer['faces'].values()))
                preview.append(face['texture'])
            else:
                slots = layer['slots']
                base = slots.get('base_texture') or slots.get('layer0')
                overlay = slots.get('overlay_side') or slots.get('overlay_texture') or slots.get('standard_none') or slots.get('all') or slots.get('side') or slots.get('particle')
                preview.extend(t for t in (base, overlay) if t)
        if not preview: continue
        namespace, block_name = identifier.split(':', 1)
        path = textures[preview[-1]]['name']
        folder = path.rsplit('/', 1)[0].removeprefix('block/')
        blocks.append({'id': identifier, 'label': labels.get(f'block.{namespace}.{block_name}', block_name.replace('_', ' ').title()),
                       'family': folder, 'blockstate': resources[f'blockstates/{identifier}'], 'layers': layers, 'preview': list(dict.fromkeys(preview))})
    if not states and not textures: raise ValueError(f'No resources found in {repo}')
    return {'name': name, 'branch': branch,
            'images': f'https://raw.githubusercontent.com/ChiselTeam/{repo}/{revision}/',
            'source': f'https://github.com/ChiselTeam/{repo}/blob/{revision}/',
            'repository': f'https://github.com/ChiselTeam/{repo}', 'textures': textures, 'blocks': blocks}


def index_project(name, repo, branch):
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'ChiselTeam-site'}
    if os.environ.get('GITHUB_TOKEN'): headers['Authorization'] = 'Bearer ' + os.environ['GITHUB_TOKEN']
    request = Request(f'https://api.github.com/repos/ChiselTeam/{repo}/git/ref/heads/{branch}', headers=headers)
    with urlopen(request, timeout=60) as response: revision = json.load(response)['object']['sha']
    # One archive request avoids thousands of individual model API requests.
    with urlopen(f'https://codeload.github.com/ChiselTeam/{repo}/zip/{revision}', timeout=120) as response:
        data = response.read()
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        return build_project(name, repo, branch, revision, archive)


def main():
    projects = [index_project(*project) for project in PROJECTS]
    output = Path(__file__).resolve().parents[1] / 'dist/assets/data/textures.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({'projects': projects}, separators=(',', ':')) + '\n')
    print(f"Indexed {sum(len(p['blocks']) for p in projects)} base blocks")


if __name__ == '__main__': main()
