"""Render two new podcast inserts with Blender's background renderer."""

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


SAGE = (0.40, 0.59, 0.51)
WARM = (1.0, 0.77, 0.57)
COOL = (0.63, 0.78, 0.88)


def material(name, color, roughness=0.42, metal=0.0, texture=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    graph = mat.node_tree
    shader = graph.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Emission Color'].default_value = (*color, 1)
    shader.inputs['Emission Strength'].default_value = emission
    if texture:
        noise = graph.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 115
        noise.inputs['Roughness'].default_value = .65
        bump = graph.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = texture
        bump.inputs['Distance'].default_value = .025
        graph.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        graph.links.new(bump.outputs['Normal'], shader.inputs['Normal'])
    return mat


def assign(obj, name, mat):
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def rounded(name, location, size, surface, radius=.04):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = assign(bpy.context.object, name, surface)
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = obj.modifiers.new('Machined edges', 'BEVEL')
    bevel.width = radius
    bevel.segments = 3
    obj.modifiers.new('Surface normals', 'WEIGHTED_NORMAL')
    return obj


def tube(name, location, radius, depth, surface, bevel=.02, direction=(0, 0, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=radius, depth=depth, location=location)
    obj = assign(bpy.context.object, name, surface)
    obj.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
    mod = obj.modifiers.new('Soft bevel', 'BEVEL')
    mod.width = bevel
    mod.segments = 3
    obj.modifiers.new('Surface normals', 'WEIGHTED_NORMAL')
    for poly in obj.data.polygons:
        poly.use_smooth = len(poly.vertices) == 4
    return obj


def wires(name, paths, surface, thickness, resolution=1):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = thickness
    curve.bevel_resolution = resolution
    for points in paths:
        line = curve.splines.new('POLY')
        line.points.add(len(points) - 1)
        for knot, point in zip(line.points, points):
            knot.co = (*point, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(surface)
    return obj


def cable(points, surface):
    curve = bpy.data.curves.new('XLR cable', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = .023
    curve.bevel_resolution = 3
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points) - 1)
    for node, point in zip(spline.bezier_points, points):
        node.co = point
        node.handle_left_type = node.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new('XLR cable', curve)
    bpy.context.scene.collection.objects.link(obj)
    curve.materials.append(surface)


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def light(name, position, target, color, power, size, shape='DISK', size_y=None):
    src = bpy.data.lights.new(name, 'AREA')
    src.color = color
    src.energy = power
    src.shape = shape
    src.size = size
    if size_y is not None:
        src.size_y = size_y
    obj = bpy.data.objects.new(name, src)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position
    aim(obj, target)


def camera(name, start, end, frames, lens, focus_distance, fstop):
    optics = bpy.data.cameras.new(name)
    optics.lens = lens
    optics.dof.use_dof = True
    optics.dof.aperture_fstop = fstop
    optics.dof.focus_distance = focus_distance
    obj = bpy.data.objects.new(name, optics)
    bpy.context.scene.collection.objects.link(obj)
    for index, (position, target) in zip(frames, (start, end)):
        obj.location = position
        aim(obj, target)
        obj.keyframe_insert(data_path='location', frame=index)
        obj.keyframe_insert(data_path='rotation_euler', frame=index)
    return obj


def microphone():
    case = material('Graphite anodized body', (.072, .082, .082), .31, .64, .18)
    grille = material('Steel grille', (.16, .18, .17), .34, .83)
    rubber = material('Soft-touch fittings', (.021, .025, .026), .66)
    trim = material('Satin sage detail', SAGE, .32, .61)
    cloth = material('Acoustic fabric', (.025, .031, .033), .88, texture=.32)
    desk = material('Smoked walnut', (.098, .053, .030), .44, texture=.16)
    rounded('Walnut desktop', (0, 0, -.16), (18, 14, .28), desk)
    rounded('Studio back wall', (0, 4, 4), (22, .18, 11), cloth)
    for col in range(26):
        rounded('Acoustic diffuser', (-6.5 + col * .48, 3.80, 3), (.35, .24, 5.3), cloth, .022)

    center = Vector((1.12, 0, 1.42))
    direction = Vector((.89, -.28, .36)).normalized()
    orientation = direction.to_track_quat('Z', 'Y')

    def place(x, y, z):
        return center + orientation @ Vector((x, y, z))

    tube('Weighted stand foot', (.88, .33, .08), .57, .15, rubber, .043)
    tube('Stand stem', (.88, .32, .62), .073, 1.03, case)
    tube('Mount joint', (.89, .23, 1.09), .20, .20, case, .025, (0, 1, 0))
    tube('Capsule mount', place(0, 0, -.84), .38, .41, rubber, .046, direction)
    tube('Microphone barrel', place(0, 0, -.40), .386, 1.00, case, .064, direction)
    tube('Sage machined ring', place(0, 0, .105), .400, .032, trim, .006, direction)
    tube('Dark foam under grille', place(0, 0, .495), .368, .79, cloth, .057, direction)

    def wrap(angle, z):
        radius = .395 - .14 * (max(0, z - .69) / .28) ** 2
        return place(math.cos(angle) * radius, math.sin(angle) * radius, z)

    mesh = []
    for turn in (-1, 1):
        for index in range(80):
            phase = index * math.tau / 80
            mesh.append([wrap(phase + turn * u / 54 * 1.18, .13 + .84 * u / 54) for u in range(55)])
    for z in (.15, .94):
        mesh.append([wrap(i * math.tau / 128, z) for i in range(129)])
    wires('Cross-woven grille', mesh, grille, .0040)
    tube('Rounded grille nose', place(0, 0, .937), .246, .048, grille, .021, direction)
    cable([(-8, 1.7, .024), (-1.2, 1.09, .025), (.22, .80, .035),
           (.65, .63, .31), tuple(place(0, 0, -.98))], rubber)

    light('Softbox above', (0, -3, 5), (1.2, 0, 1.5), WARM, 550, 4)
    light('Sage strip behind the grille', (3, 2, 4.35), (1.1, 0, 1.4), SAGE, 810, 4, 'RECTANGLE', .86)
    light('Cool front fill', (4.3, -4, 2), (1.5, 0, 1.4), COOL, 110, 2.5)
    light('Warm wall wash', (-3.5, 1.8, 3.4), (0, 4, 2.3), WARM, 190, 2.6)
    return camera('01 - Microphone dolly', ((4.25, -7.15, 2.8), (.20, 0, 1.20)),
                  ((3.52, -6.60, 2.45), (.20, 0, 1.27)), (1, 96), 55, 7.30, 5.4)


def mixer():
    housing = material('Graphite console', (.052, .061, .059), .36, .49, .12)
    shell = material('Dark rail', (.012, .016, .017), .57, .2)
    fader = material('Fader aluminum', (.20, .25, .235), .29, .77)
    mark = material('Subtle white markings', (.42, .44, .39), .46)
    wood = material('Studio tabletop', (.071, .041, .029), .45, texture=.11)
    active = material('Sage signal', (.22, .51, .39), .36, emission=2.8)
    hot = material('Ivory signal', (.67, .58, .37), .36, emission=1.6)
    resting = material('Meter asleep', (.024, .046, .041), .41)
    rounded('Studio tabletop', (0, 0, -.18), (20, 20, .32), wood)
    rounded('Mixer chassis', (1.3, 0, .15), (4.55, 3.95, .31), shell, .13)
    rounded('Machined top plate', (1.3, 0, .342), (4.45, 3.85, .14), housing, .10)

    for channel in range(7):
        x = -.54 + .52 * channel
        rounded('Fader channel inlay', (x, -.68, .418), (.105, 1.42, .025), shell, .018)
        cap = rounded('Motorized fader', (x, -.86 + .10 * (channel % 3), .49), (.24, .22, .14), fader, .043)
        lip = rounded('Fader center index', (0, 0, 0), (.176, .027, .009), mark, .002)
        lip.parent = cap
        lip.location = (0, 0, .073)
        if channel in (1, 4, 5):
            origin = cap.location.y
            for n, dy in ((1, 0), (27, .28 + .06 * channel), (55, .19), (72, .23)):
                cap.location.y = origin + dy
                cap.keyframe_insert(data_path='location', index=1, frame=n)
        for tick in range(7):
            rounded('Fader scale', (x + .151, -1.29 + .18 * tick, .421), (.045, .008, .008), mark, .003)
        tube('Monitor trim', (x, 1.48, .48), .13, .14, fader, .021)
        rounded('Trim pointer', (x, 1.53, .553), (.018, .09, .012), mark, .006)
        for ix in range(10):
            led = rounded('Signal meter element', (x, -.03 + .125 * ix, .423), (.23, .068, .016), resting, .009)
            on = rounded('Signal meter lamp', (x, led.location.y, .435), (.201, .052, .009), hot if ix >= 8 else active, .008)
            for n in range(1, 74, 3):
                level = 5.6 + 2.7 * math.sin(n * .159 + channel * .49) + 1.15 * math.sin(n * .36 - channel)
                on.hide_render = ix > level
                on.keyframe_insert(data_path='hide_render', frame=n)

    for row in range(4):
        for col in range(2):
            rounded('Transport key housing', (3.04 + col * .25, -.80 + .28 * row, .445), (.21, .2, .06), shell, .03)
            rounded('Transport key light', (3.04 + col * .25, -.80 + .28 * row, .478), (.12, .085, .013), active if row == 1 else fader, .017)
    light('Overhead soft key', (0, -1, 6), (1.4, 0, 0), WARM, 480, 5)
    light('Long sage reflection', (4, 2.9, 3.1), (2.1, 0, 0), SAGE, 440, 3.6, 'RECTANGLE', 1.10)
    light('Cool side detail', (2, -4, 2.8), (1.3, 0, 0), COOL, 85, 2)
    return camera('02 - Mixer glide', ((2.58, -4.16, 5.2), (.13, .16, 0)),
                  ((1.70, -3.66, 5.2), (.09, .25, 0)), (1, 72), 42, 6.1, 9.0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('shot', choices=('mic', 'mixer'))
    parser.add_argument('output', type=Path)
    parser.add_argument('--preview', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 12
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value = (.16, .185, .195, 1)
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = .29
    scene.view_settings.view_transform = 'AgX'
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.compression = 12
    scene.frame_start, scene.frame_end = (1, 96) if args.shot == 'mic' else (1, 72)
    scene.camera = microphone() if args.shot == 'mic' else mixer()
    if args.preview:
        scene.frame_set(scene.frame_end // 2)
        scene.render.filepath = str(args.output / f'{args.shot}-preview.png')
        bpy.ops.render.render(write_still=True)
    else:
        scene.frame_set(1)
        scene.render.filepath = str(args.output / f'{args.shot}_')
        bpy.ops.render.render(animation=True)


if __name__ == '__main__':
    main()
