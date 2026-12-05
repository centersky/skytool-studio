"""Trusted Blender 4.5 bridge. Uploads contain data only, never Python or .blend files."""
import bpy
import numpy as np
from mathutils import Matrix
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import sys
import time
import zlib

JOB = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
START = time.time()
ROTATION = Matrix.Rotation(math.pi / 2, 4, 'X')  # Three Y-up -> Blender Z-up, right handed


def progress(text):
    print('SKYTOOL_PROGRESS ' + text, flush=True)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def resource(record, dtype=None):
    path = JOB / record['file']
    if path.parent not in (JOB / 'images', JOB / 'buffers'):
        raise ValueError('Unsafe resource path')
    data = path.read_bytes()
    if digest(data) != record['sha256']:
        raise ValueError('Independent resource hash mismatch: ' + record['file'])
    if dtype:
        array = np.frombuffer(data, dtype=dtype).copy()
        if len(array) != record['count'] * record['itemSize']:
            raise ValueError('Independent buffer length mismatch')
        return array
    return data


def png_pixels(data):
    """Decode uploaded lossless PNG bytes independently, before any color management."""
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError('Not a PNG')
    offset, packed = 8, bytearray()
    width = height = channels = None
    while offset < len(data):
        length = struct.unpack_from('>I', data, offset)[0]
        kind = data[offset+4:offset+8]
        payload = data[offset+8:offset+8+length]
        crc = struct.unpack_from('>I', data, offset+8+length)[0]
        if zlib.crc32(kind + payload) != crc:
            raise ValueError('PNG CRC mismatch')
        if kind == b'IHDR':
            width, height, depth, color, compression, filtering, interlace = struct.unpack('>IIBBBBB', payload)
            if depth != 8 or color not in (2, 6) or compression or filtering or interlace:
                raise ValueError('Unsupported PNG format')
            channels = 4 if color == 6 else 3
        elif kind == b'IDAT':
            packed.extend(payload)
        offset += 12 + length
        if kind == b'IEND':
            break
    stride = width * channels
    inflater = zlib.decompressobj()
    raw = inflater.decompress(bytes(packed), (stride + 1) * height + 1)
    if len(raw) != (stride + 1) * height or not inflater.eof:
        raise ValueError('Incomplete or oversized PNG')
    rows, prev = [], bytearray(stride)
    for y in range(height):
        at = y * (stride + 1)
        mode, row = raw[at], bytearray(raw[at+1:at+1+stride])
        if mode == 1:
            for x in range(channels, stride):
                row[x] = (row[x] + row[x-channels]) & 255
        elif mode in (2, 3, 4):
            for x in range(stride):
                a, b = row[x-channels] if x >= channels else 0, prev[x]
                c = prev[x-channels] if x >= channels else 0
                if mode == 2:
                    predictor = b
                elif mode == 3:
                    predictor = (a + b) // 2
                else:
                    p = a + b - c
                    pa, pb, pc = abs(p-a), abs(p-b), abs(p-c)
                    predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
                row[x] = (row[x] + predictor) & 255
        elif mode != 0:
            raise ValueError('Unsupported PNG filter')
        rows.append(bytes(row))
        prev = row
    pixels = np.frombuffer(b''.join(rows), np.uint8).reshape(height, width, channels)
    if channels == 3:
        pixels = np.concatenate((pixels, np.full((height, width, 1), 255, np.uint8)), axis=2)
    return pixels


def matrix(values):
    return Matrix(np.array(values, dtype=np.float64).reshape(4, 4).T.tolist())


def main():
    progress('Validating exact mesh buffers and texture pixels…')
    manifest = json.loads((JOB / 'manifest.json').read_text(encoding='utf-8-sig'))
    if manifest['version'] != 1 or (manifest['width'], manifest['height']) != (3840, 2160):
        raise ValueError('Unsupported snapshot version/dimensions')
    if any('registrationPreview' in item or item.get('name') == 'Runtime registration preview' for item in manifest['materials']):
        raise ValueError('Generated registration previews were removed. Reload the vehicle before rendering.')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    image_cache = {}
    glass_ids = {material for mesh in manifest['meshes'] if mesh['shader'].lower() == 'vehicle_vehglass.sps' for material in mesh['materials']}
    texture_audit = []
    for source in manifest['images']:
        data = resource(source)
        pixels = png_pixels(data)
        if list(pixels.shape[:2]) != [source['height'], source['width']] or digest(pixels.tobytes()) != source['pixelSha256']:
            raise ValueError('Independent decoded texture pixel mismatch: ' + source['file'])
        texture_audit.append({'file': source['file'], 'width': source['width'], 'height': source['height'], 'sha256': digest(data), 'pixelSha256': digest(pixels.tobytes()), 'exact': True})

    def load_image(file, color_space):
        key = (file, color_space)
        if key not in image_cache:
            image = bpy.data.images.load(str(JOB / file), check_existing=False)
            image.alpha_mode = 'STRAIGHT'
            image.colorspace_settings.name = 'sRGB' if color_space == 'srgb' else 'Non-Color'
            image_cache[key] = image
        return image_cache[key]

    def build_material(source):
        material = bpy.data.materials.new(source['id'] + '_' + source['name'])
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        nodes.clear()
        def node(kind):
            return nodes.new(kind)
        def math_node(operation, a, b=None):
            item = node('ShaderNodeMath'); item.operation = operation
            for index, value in enumerate([a, b]):
                if value is None:
                    continue
                if isinstance(value, (int, float)):
                    item.inputs[index].default_value = value
                else:
                    links.new(value, item.inputs[index])
            return item.outputs[0]
        def multiply_color(socket, color):
            item = node('ShaderNodeVectorMath'); item.operation = 'MULTIPLY'
            links.new(socket, item.inputs[0]); item.inputs[1].default_value = color
            return item.outputs[0]
        def map_node(key):
            binding = source['maps'].get(key)
            if binding is None:
                return None
            uv = node('ShaderNodeUVMap'); uv.uv_map = binding['channel']
            split = node('ShaderNodeSeparateXYZ'); links.new(uv.outputs['UV'], split.inputs[0])
            m = binding['matrix']
            u = math_node('ADD', math_node('ADD', math_node('MULTIPLY', split.outputs['X'], m[0]), math_node('MULTIPLY', split.outputs['Y'], m[3])), m[6])
            v = math_node('ADD', math_node('ADD', math_node('MULTIPLY', split.outputs['X'], m[1]), math_node('MULTIPLY', split.outputs['Y'], m[4])), m[7])
            if not binding['flipY']:
                v = math_node('SUBTRACT', 1, v)
            if binding['wrapS'] == 1002:
                u = math_node('PINGPONG', u, 1); v = math_node('PINGPONG', v, 1)
            combine = node('ShaderNodeCombineXYZ'); links.new(u, combine.inputs['X']); links.new(v, combine.inputs['Y'])
            image = node('ShaderNodeTexImage'); image.image = load_image(binding['image'], binding['colorSpace'])
            image.extension = 'EXTEND' if binding['wrapS'] == 1001 else 'REPEAT'
            image.interpolation = 'Linear'
            links.new(combine.outputs[0], image.inputs['Vector'])
            return image
        def channel(image, key):
            item = node('ShaderNodeSeparateColor'); links.new(image.outputs['Color'], item.inputs['Color'])
            return item.outputs[key]
        output = node('ShaderNodeOutputMaterial')
        maps = {key: map_node(key) for key in source['maps']}
        diffuse = maps.get('map')
        if source['type'] == 'emission':
            shader = node('ShaderNodeEmission')
            # Existing white diffusers are actual emitting surfaces, not a bloom/filter substitute.
            shader.inputs['Strength'].default_value = 6
            if diffuse:
                links.new(multiply_color(diffuse.outputs['Color'], source['color']), shader.inputs['Color'])
            else:
                shader.inputs['Color'].default_value = (*source['color'], 1)
        else:
            shader = node('ShaderNodeBsdfPrincipled')
            # Blender compresses custom split normals internally. Preserve the exact
            # Float32 source normal separately and use its inverse-transpose transform
            # in the shader, avoiding that direction quantization on imported surfaces.
            attribute_normal = node('ShaderNodeAttribute'); attribute_normal.attribute_name = 'skytool_source_normal'
            world_normal = node('ShaderNodeVectorTransform'); world_normal.vector_type = 'NORMAL'; world_normal.convert_from = 'OBJECT'; world_normal.convert_to = 'WORLD'
            links.new(attribute_normal.outputs['Vector'], world_normal.inputs['Vector'])
            normalized = node('ShaderNodeVectorMath'); normalized.operation = 'NORMALIZE'; links.new(world_normal.outputs[0], normalized.inputs[0])
            source_normal = normalized.outputs[0]
            shader.inputs['Base Color'].default_value = (*source['color'], 1)
            base = multiply_color(diffuse.outputs['Color'], source['color']) if diffuse else None
            if maps.get('aoMap'):
                ao = channel(maps['aoMap'], 'Red')
                factor = math_node('ADD', math_node('MULTIPLY', ao, source['aoMapIntensity']), 1-source['aoMapIntensity'])
                scale = node('ShaderNodeVectorMath'); scale.operation = 'SCALE'
                if base:
                    links.new(base, scale.inputs[0])
                else:
                    scale.inputs[0].default_value = source['color']
                links.new(factor, scale.inputs['Scale']); base = scale.outputs[0]
            if base:
                links.new(base, shader.inputs['Base Color'])
            for target, key, component, factor in [('Metallic', 'metalnessMap', 'Blue', source['metalness']), ('Roughness', 'roughnessMap', 'Green', source['roughness']), ('Coat Weight', 'clearcoatMap', 'Red', source['clearcoat']), ('Coat Roughness', 'clearcoatRoughnessMap', 'Green', source['clearcoatRoughness'])]:
                shader.inputs[target].default_value = factor
                if maps.get(key):
                    links.new(math_node('MULTIPLY', channel(maps[key], component), factor), shader.inputs[target])
            shader.inputs['IOR'].default_value = source['ior']
            shader.inputs['Emission Color'].default_value = (*source['emissive'], 1)
            # Preview gain has no physical radiance unit. Calibrate only materials
            # explicitly bound by the live emergency controller, never by name/bone.
            shader.inputs['Emission Strength'].default_value = source['emissiveIntensity'] * (50 if source.get('emergency') else 1)
            if maps.get('emissiveMap'):
                links.new(multiply_color(maps['emissiveMap'].outputs['Color'], source['emissive']), shader.inputs['Emission Color'])
            normal = source_normal
            if maps.get('normalMap'):
                encoded = maps['normalMap'].outputs['Color']
                subtract = node('ShaderNodeVectorMath'); subtract.operation = 'SUBTRACT'; links.new(encoded, subtract.inputs[0]); subtract.inputs[1].default_value = (.5, .5, 0)
                scaled = multiply_color(subtract.outputs[0], (*source['normalScale'], 1))
                add = node('ShaderNodeVectorMath'); add.operation = 'ADD'; links.new(scaled, add.inputs[0]); add.inputs[1].default_value = (.5, .5, 0)
                tangent = node('ShaderNodeNormalMap'); tangent.uv_map = source['maps']['normalMap']['channel']; links.new(add.outputs[0], tangent.inputs['Color']); normal = tangent.outputs['Normal']
            if maps.get('bumpMap'):
                bump = node('ShaderNodeBump'); bump.inputs['Distance'].default_value = abs(source['bumpScale']); bump.invert = source['bumpScale'] < 0
                links.new(maps['bumpMap'].outputs['Color'], bump.inputs['Height'])
                if normal:
                    links.new(normal, bump.inputs['Normal'])
                normal = bump.outputs['Normal']
            if normal:
                links.new(normal, shader.inputs['Normal'])
                links.new(normal, shader.inputs['Coat Normal'])
            if source['transparent'] or source['alphaTest'] > 0:
                alpha = source['opacity']
                if diffuse:
                    alpha = math_node('MULTIPLY', diffuse.outputs['Alpha'], alpha)
                if maps.get('alphaMap'):
                    alpha = math_node('MULTIPLY', channel(maps['alphaMap'], 'Green'), alpha)
                if source['alphaTest'] > 0:
                    mask = math_node('GREATER_THAN', alpha, source['alphaTest'])
                    alpha = math_node('MULTIPLY', alpha, mask) if source['transparent'] else mask
                if isinstance(alpha, (float, int)):
                    shader.inputs['Alpha'].default_value = alpha
                else:
                    links.new(alpha, shader.inputs['Alpha'])
        surface = shader.outputs[0]
        if source.get('surface') == 'glass' or source['id'] in glass_ids:
            # A thin car window transmits the interior instead of becoming diffuse
            # white paint under large lights. Keep actual tint/map pixels and alpha,
            # with dielectric Fresnel reflection; no solidify or duplicate panes.
            coverage = source['opacity']
            if diffuse:
                coverage = math_node('MULTIPLY', diffuse.outputs['Alpha'], coverage)
            if maps.get('alphaMap'):
                coverage = math_node('MULTIPLY', channel(maps['alphaMap'], 'Green'), coverage)
            if source['alphaTest'] > 0:
                coverage = math_node('MULTIPLY', coverage, math_node('GREATER_THAN', coverage, source['alphaTest']))
            tint = node('ShaderNodeMixRGB'); tint.blend_type = 'MIX'; tint.inputs[1].default_value = (1, 1, 1, 1)
            if isinstance(coverage, (float, int)):
                tint.inputs[0].default_value = coverage
            else:
                links.new(coverage, tint.inputs[0])
            if base:
                links.new(base, tint.inputs[2])
            else:
                tint.inputs[2].default_value = (*source['color'], 1)
            thin = node('ShaderNodeBsdfTransparent'); links.new(tint.outputs[0], thin.inputs['Color'])
            reflection = node('ShaderNodeBsdfGlossy'); reflection.inputs['Roughness'].default_value = source['roughness']; links.new(normal, reflection.inputs['Normal'])
            fresnel = node('ShaderNodeFresnel'); fresnel.inputs['IOR'].default_value = source['ior']; links.new(normal, fresnel.inputs['Normal'])
            mix = node('ShaderNodeMixShader'); links.new(math_node('MULTIPLY', fresnel.outputs[0], coverage), mix.inputs[0]); links.new(thin.outputs[0], mix.inputs[1]); links.new(reflection.outputs[0], mix.inputs[2]); surface = mix.outputs[0]
        if source['side'] != 2:
            geometry = node('ShaderNodeNewGeometry'); transparent = node('ShaderNodeBsdfTransparent'); mix = node('ShaderNodeMixShader')
            factor = geometry.outputs['Backfacing'] if source['side'] == 0 else math_node('SUBTRACT', 1, geometry.outputs['Backfacing'])
            links.new(factor, mix.inputs[0]); links.new(surface, mix.inputs[1]); links.new(transparent.outputs[0], mix.inputs[2]); surface = mix.outputs[0]
        links.new(surface, output.inputs['Surface'])
        return material

    materials = {source['id']: build_material(source) for source in manifest['materials']}
    mesh_audit = []
    vehicle_objects = []
    for source in manifest['meshes']:
        buffers = {key: resource(value, '<f4') for key, value in source['attributes'].items()}
        positions = buffers['position'].reshape(-1, 3)
        normals = buffers['normal'].reshape(-1, 3)
        indices = resource(source['indices'], '<u4')
        assignments = resource(source['triangleMaterials'], '<u4')
        if not np.isfinite(positions).all() or not np.isfinite(normals).all() or indices.max() >= len(positions):
            raise ValueError('Invalid geometry')
        mesh = bpy.data.meshes.new(source['id'])
        mesh.vertices.add(len(positions)); mesh.vertices.foreach_set('co', positions.ravel())
        mesh.loops.add(len(indices)); mesh.loops.foreach_set('vertex_index', indices)
        mesh.polygons.add(len(assignments)); mesh.polygons.foreach_set('loop_start', np.arange(0, len(indices), 3, dtype=np.int32)); mesh.polygons.foreach_set('loop_total', np.full(len(assignments), 3, dtype=np.int32))
        for material in source['materials']:
            mesh.materials.append(materials[material])
        mesh.polygons.foreach_set('material_index', assignments); mesh.polygons.foreach_set('use_smooth', np.ones(len(assignments), dtype=np.bool_))
        mesh.update(calc_edges=True)
        for key, values in buffers.items():
            if key.startswith('uv'):
                uv = mesh.uv_layers.new(name=key)
                uv.data.foreach_set('uv', values.reshape(-1, 2)[indices].ravel())
        mesh.normals_split_custom_set_from_vertices(normals.tolist())
        exact_normals = mesh.attributes.new(name='skytool_source_normal', type='FLOAT_VECTOR', domain='POINT')
        exact_normals.data.foreach_set('vector', normals.ravel())
        obj = bpy.data.objects.new(source['id'] + '_' + source['name'], mesh)
        scene.collection.objects.link(obj)
        obj.matrix_world = ROTATION @ matrix(source['matrix'])
        if source['role'] == 'vehicle':
            vehicle_objects.append(obj)
        # Read back the independent Blender arrays, not just uploaded counts.
        actual_positions = np.empty(len(positions) * 3, dtype=np.float32); mesh.vertices.foreach_get('co', actual_positions)
        actual_indices = np.empty(len(indices), dtype=np.uint32); mesh.loops.foreach_get('vertex_index', actual_indices)
        actual_assignments = np.empty(len(assignments), dtype=np.uint32); mesh.polygons.foreach_get('material_index', actual_assignments)
        if not np.array_equal(actual_positions, positions.ravel()) or not np.array_equal(actual_indices, indices) or not np.array_equal(actual_assignments, assignments):
            raise ValueError('Reconstructed geometry/material mismatch: ' + source['name'])
        uv_audit = {}
        for key, values in buffers.items():
            if key.startswith('uv'):
                actual = np.empty(len(indices) * 2, dtype=np.float32); mesh.uv_layers[key].data.foreach_get('uv', actual)
                expected = values.reshape(-1, 2)[indices].ravel()
                if not np.array_equal(actual, expected):
                    raise ValueError('Reconstructed UV mismatch: ' + source['name'])
                uv_audit[key] = {'sourceSha256': digest(values.tobytes()), 'cornerSha256': digest(actual.tobytes()), 'exact': True}
        # Blender normalizes custom normals; verify direction, without inventing normals.
        actual_normals = np.array([item.vector[:] for item in mesh.corner_normals], dtype=np.float32)
        expected_normals = normals[indices]
        lengths = np.linalg.norm(expected_normals, axis=1)
        valid = lengths > 1e-8
        normal_error = float(np.max(np.abs(actual_normals[valid] - expected_normals[valid] / lengths[valid, None]))) if valid.any() else 0
        stored_normals = np.empty(normals.size, dtype=np.float32); exact_normals.data.foreach_get('vector', stored_normals)
        if not np.array_equal(stored_normals, normals.ravel()):
            raise ValueError('Exact source normal attribute mismatch: ' + source['name'])
        transform_error = max(abs(a-b) for row_a, row_b in zip(obj.matrix_world, ROTATION @ matrix(source['matrix'])) for a, b in zip(row_a, row_b))
        if transform_error > 1e-5:
            raise ValueError('Reconstructed transform mismatch')
        mesh_audit.append({'id': source['id'], 'role': source['role'], 'vertices': len(positions), 'triangles': len(assignments), 'positionSha256': digest(actual_positions.tobytes()), 'indexSha256': digest(actual_indices.tobytes()), 'materialSha256': digest(actual_assignments.tobytes()), 'uvs': uv_audit, 'normalSha256': digest(stored_normals.tobytes()), 'splitNormalQuantizationMaxError': normal_error, 'transformMaxError': transform_error, 'shader': source['shader'], 'diffuseTarget': source['diffuseTarget'], 'sourceUvChannel': source['sourceUvChannel'], 'exact': True})
    if not vehicle_objects or len({obj.name for obj in vehicle_objects}) != len(vehicle_objects):
        raise ValueError('Missing or duplicated vehicle objects')
    progress('Exact geometry, UVs and texture pixels validated. Preparing path tracing…')
    world = bpy.data.worlds.new('Dark garage ambient'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.11, .13, .16, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .08
    def area(name, energy, size, position, target, size_y=None, color=(1, 1, 1)):
        light = bpy.data.lights.new(name, 'AREA'); light.energy = energy * manifest['light']; light.color = color
        light.shape = 'RECTANGLE'; light.size = size; light.size_y = size_y or size
        obj = bpy.data.objects.new(name, light); scene.collection.objects.link(obj)
        point = ROTATION @ __import__('mathutils').Vector((*position, 1))
        aim = ROTATION @ __import__('mathutils').Vector((*target, 1))
        obj.location = point.to_3d(); obj.rotation_euler = (aim.to_3d() - obj.location).to_track_quat('-Z', 'Y').to_euler()
    # Physical illumination belongs to the room; nothing is attached to/added to the car.
    # The actual ceiling tubes supply the key illumination and visible reflections.
    # A broad overhead rectangle would wash out the hexagon reflections in glass.
    if manifest['background'] == 'studio':
        area('Ceiling soft illumination', 500, 6.2, (0, 3.48, 0), (0, 0, 0), 5)
    area('Left wall bounce', 45, 5.2, (-4.7, 2, .3), (0, 1, 0), 1.8)
    area('Right wall bounce', 35, 5.2, (4.7, 2, .3), (0, 1, 0), 1.8)
    area('Entrance softbox', 120, 4, (0, 2.7, 5.7), (0, 1, 0), 2.2)
    area('Rear softbox', 140, 4.4, (0, 2.65, -4.65), (0, 1.05, 0), 1.7)
    if manifest['background'] == 'garage':
        area('Workbench task lighting', 50, 4.2, (.5, 2.06, -5.21), (.5, .95, -5.35), .18, (1, .91, .77))
    camera_data = bpy.data.cameras.new('Skytool photo camera'); camera = bpy.data.objects.new('Skytool photo camera', camera_data); scene.collection.objects.link(camera); scene.camera = camera
    camera.matrix_world = ROTATION @ matrix(manifest['camera']['matrix'])
    # Three stores vertical FOV. Blender HORIZONTAL fit must account for 16:9.
    camera_data.sensor_fit = 'HORIZONTAL'; camera_data.sensor_width = 36
    camera_data.lens = 36 / (2 * math.tan(math.radians(manifest['camera']['fov']) / 2) * 3840 / 2160)
    camera_data.clip_start = manifest['camera']['near']; camera_data.clip_end = manifest['camera']['far']
    camera_data.dof.use_dof = True; camera_data.dof.focus_distance = manifest['camera']['focus']; camera_data.dof.aperture_fstop = 8
    scene.render.resolution_x = 3840; scene.render.resolution_y = 2160; scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.image_settings.color_depth = '8'
    scene.render.film_transparent = False; scene.render.filepath = str(JOB / 'photo.png')
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.view_settings.exposure = 0
    scene.cycles.samples = 256; scene.cycles.use_adaptive_sampling = True; scene.cycles.adaptive_threshold = .01
    scene.cycles.use_denoising = True; scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 12; scene.cycles.diffuse_bounces = 6; scene.cycles.glossy_bounces = 8; scene.cycles.transmission_bounces = 8; scene.cycles.transparent_max_bounces = 16
    scene.cycles.sample_clamp_indirect = 8
    scene.cycles.use_auto_tile = True; scene.cycles.tile_size = 512
    device = 'CPU'; prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX', 'CUDA', 'HIP'):
        try:
            prefs.compute_device_type = backend; prefs.get_devices()
            accelerators = [item for item in prefs.devices if item.type == backend]
            if accelerators:
                for item in prefs.devices:
                    item.use = item.type == backend
                scene.cycles.device = 'GPU'; device = backend + ': ' + ', '.join(item.name for item in accelerators); break
        except Exception:
            pass
    # Scene archive aids independent inspection; pack original images, never alter native assets.
    for image in image_cache.values():
        image.pack()
    bpy.ops.wm.save_as_mainfile(filepath=str(JOB / 'scene.blend'), check_existing=False)
    report = {'validated': True, 'engine': 'CYCLES', 'blender': bpy.app.version_string, 'device': device, 'width': 3840, 'height': 2160,
              'samples': 256, 'adaptiveThreshold': .01, 'bounces': 12, 'denoising': True, 'colorTransform': 'AgX - Medium High Contrast',
              'vehicleMeshes': len(vehicle_objects), 'vehicleTriangles': sum(row['triangles'] for row in mesh_audit if row['role'] == 'vehicle'),
              'stageMeshes': sum(row['role'] == 'stage' for row in mesh_audit), 'meshAudit': mesh_audit, 'textureAudit': texture_audit,
              'materialAudit': [{'id': item['id'], 'surface': 'glass' if item['id'] in glass_ids else item.get('surface', 'standard'), 'maps': item['maps'], 'exactSourceNormals': True, 'emergency': item.get('emergency', False), 'sourceEmissiveIntensity': item['emissiveIntensity'], 'cyclesEmissionUnitScale': 50 if item.get('emergency') else 1} for item in manifest['materials']],
              'glassModel': 'Thin dielectric Fresnel reflection and source-textured transmission; no geometry thickness or duplicate panes',
              'garageWallDiamonds': sum(item['name'] == 'wall_diamond_led' for item in manifest['meshes']) // 4,
              'geometrySubstituted': False, 'vehicleComponentsAdded': 0, 'limitations': manifest['limitations'], 'gameRuntimeVerified': False}
    (JOB / 'transfer-validation.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    if '--validate-only' in sys.argv:
        progress('Transfer validation complete.'); return
    progress('Cycles 4K path tracing on ' + device + '…')
    bpy.ops.render.render(write_still=True)
    png = (JOB / 'photo.png').read_bytes()
    if struct.unpack_from('>II', png, 16) != (3840, 2160):
        raise ValueError('Final PNG dimensions mismatch')
    report['pngSha256'] = digest(png); report['elapsedSeconds'] = round(time.time() - START, 2)
    (JOB / 'validation.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    progress('Validated 3840 × 2160 PNG complete.')


try:
    main()
except Exception as error:
    (JOB / 'failure.json').write_text(json.dumps({'error': str(error), 'geometrySubstituted': False}), encoding='utf-8')
    raise
