import bpy, sys, math, random
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from mathutils.geometry import tessellate_polygon
import bmesh

local = Path.home()/'Library/Application Support/Blender/5.1/scripts/addons'
sys.path.insert(0,str(local))
import MB_Lab as lab
lab.register()
lab.algorithms.remove_censors = lambda: None
TEXTURES = local/'MB_Lab/data/textures'
OUT = Path(sys.argv[-1]).resolve()
OUT.mkdir(parents=True, exist_ok=True)

def rgba(code):
    def lin(c): return c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4
    return (*[lin(int(code[i:i+2],16)/255) for i in (0,2,4)],1)

def material(name, color, roughness=.45, metal=0, texture=None, sheen=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color=rgba(color)
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=rgba(color)
    bs.inputs['Roughness'].default_value=roughness
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Sheen Weight'].default_value=sheen
    if texture:
        image=bpy.data.images.load(str(TEXTURES/texture),check_existing=True)
        node=mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=image
        mat.node_tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])
    return mat

def make_dancer(is_female):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    scene=bpy.context.scene
    scene.mblab_character_name='f_as01' if is_female else 'm_as01'
    scene.mblab_use_cycles=False
    scene.mblab_use_eevee=False
    scene.mblab_use_ik=False
    lab.start_lab_session()
    body=lab.mblab_humanoid.get_object()
    body.name='Tailored character'
    rig=body.find_armature()
    rig.name='Dancer rig'
    body['visual_role']='Champagne ballroom gown' if is_female else 'Midnight ballroom tailcoat'
    for m in list(body.modifiers):
        if m.type in {'DISPLACE','CORRECTIVE_SMOOTH'}: body.modifiers.remove(m)
        elif m.type=='SUBSURF': m.levels=1; bpy.ops.object.modifier_apply(modifier=m.name)
    pos=[v.co.copy() for v in body.data.vertices]
    bvh=BVHTree.FromPolygons(pos,[tuple(p.vertices) for p in body.data.polygons])
    kd=KDTree(len(pos))
    for i,v in enumerate(pos): kd.insert(v,i)
    kd.balance()

    sex='f' if is_female else 'm'
    skin=material('Textured skin','be9279',.47,texture=f'hum_{sex}_asian_albedo.png')
    bs=skin.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Subsurface Weight'].default_value=.085
    silk=material('Champagne satin' if is_female else 'Midnight wool',
                  'b98251' if is_female else '14253a',.37 if is_female else .84,
                  .13 if is_female else 0,sheen=.28 if is_female else .055)
    lining=material('Copper lining' if is_female else 'Satin lapels',
                    'a75831' if is_female else '263e57',.29,.19,sheen=.20)
    piping=material('Antique gold embroidery','dfb579',.28,.49)
    pant=material('Champagne stockings' if is_female else 'Pleated wool trousers',
                  'b4816e' if is_female else '102035',.79,sheen=.11)
    shoe=material('Satin dance shoes' if is_female else 'Leather dance shoes',
                  '502921' if is_female else '090d14',.35,.09)
    shirt=material('Ivory silk shirt','e8e6dc',.44)
    hair_mats=[material('Hair strand '+str(i),c,.41,sheen=.24) for i,c in
                enumerate(['1a1317','271b1e','312225','382627'] if is_female else
                          ['111116','1b1a1f','212025','28272c'])]
    colors={
        'eye':material('Eye whites','d0c5b8',.24),
        'iris':material('Dark brown iris','45302c',.26),
        'pupil':material('Pupils','170e12',.21),
        'mouth':material('Mouth interior','502523',.55),
        'dent':material('Teeth','ded0bf',.48),
        'lash':material('Lashes','241b19',.62)
    }
    oldslots=[m.name.lower() for m in body.data.materials]
    oldindices=[p.material_index for p in body.data.polygons]
    body.data.materials.clear()
    slots=[skin,silk,pant,shoe,colors['eye'],colors['iris'],colors['pupil'],colors['mouth'],colors['dent'],colors['lash'],shirt]
    for m in slots: body.data.materials.append(m)
    minz=min(v.z for v in pos)
    maxz=max(v.z for v in pos)
    h=maxz-minz
    def level(f): return minz+f*h
    def nearest_surface(x,z):
        hit,_,_,_=bvh.ray_cast(Vector((x,-1,z)),Vector((0,1,0)),2)
        return hit.y if hit else -.120

    remove_faces=[]
    for p,old_idx in zip(body.data.polygons,oldindices):
        x,y,z=p.center
        fraction=(z-minz)/h
        old=oldslots[old_idx]
        p.use_smooth=True
        if 'iris' in old: p.material_index=5
        elif 'pupil' in old: p.material_index=6
        elif 'cornea' in old:
            remove_faces.append(p.index)
        elif 'eyes' in old: p.material_index=4
        elif 'eyelash' in old: p.material_index=9
        elif 'tongue' in old: p.material_index=7
        elif 'teeth' in old: p.material_index=8
        elif fraction<.048:
            remove_faces.append(p.index)
        elif is_female:
            if fraction<.57 and abs(x)<.21: p.material_index=2
            elif .52<fraction<.77 and abs(x)<.19: p.material_index=1
            elif .766<=fraction<.826 and .09<abs(x)<.145: p.material_index=1
        else:
            if fraction<.575 and abs(x)<.36: p.material_index=2
            elif fraction<.855 and abs(x)<.346*(1 if fraction<.745 else .90): p.material_index=1
            elif .60<fraction<.848 and abs(x)<.366: p.material_index=1
            elif abs(x)>.35:
                # The hand ends at the wrist along the sloping neutral arm.
                wrist_dist=(abs(x)-.35)+.45*(.71-fraction)
                if wrist_dist<.276: p.material_index=1
    # Give the close-fitting tailoring sufficient physical clearance from the skin.
    for v in body.data.vertices:
        x,y,z=v.co
        fraction=(z-minz)/h
        if not is_female and .078<fraction<.52 and abs(x)>.02:
            leg_pos=.155 if x>0 else -.155
            v.co.x=leg_pos+(x-leg_pos)*1.12
            v.co.y=y*(1.12+.075*math.sin(fraction*math.pi*2))
        if (not is_female and level(.55)<z<level(.855) and abs(x)<.35):
            v.co.y=y*1.098
            if abs(x)<.2: v.co.x=x*1.035
    pos=[v.co.copy() for v in body.data.vertices]
    bvh=BVHTree.FromPolygons(pos,[tuple(p.vertices) for p in body.data.polygons])

    def weighted(co):
        _,i,_=kd.find(Vector(co))
        return {body.vertex_groups[g.group].name:g.weight for g in body.data.vertices[i].groups if g.weight>.00001}
    def mesh(name, verts, faces, materials, weight, indices=None):
        data=bpy.data.meshes.new(name)
        data.from_pydata(verts,[],faces)
        data.update()
        obj=bpy.data.objects.new(name,data)
        bpy.context.collection.objects.link(obj)
        obj.parent=rig
        mod=obj.modifiers.new('Skin weights','ARMATURE')
        mod.object=rig
        for m in materials: data.materials.append(m)
        for p in data.polygons:
            p.use_smooth=True
            if indices: p.material_index=indices[p.index]
        groups={}
        for i,co in enumerate(verts):
            for bone,value in weight(i,co).items():
                if bone not in groups: groups[bone]=obj.vertex_groups.new(name=bone)
                groups[bone].add([i],value,'REPLACE')
        return obj

    def patch(name, shape, mat, offset=.007):
        shape=[Vector((x,level(frac),0)) for x,frac in shape]
        verts=[]; faces=[]
        for tri in tessellate_polygon([shape]):
            a,b,c=[(shape[v].x,shape[v].y) for v in tri]
            size=8
            index={}
            for r in range(size+1):
                for j in range(size-r+1):
                    t,u=r/size,j/size
                    x=a[0]+t*(b[0]-a[0])+u*(c[0]-a[0])
                    z=a[1]+t*(b[1]-a[1])+u*(c[1]-a[1])
                    index[r,j]=len(verts)
                    verts.append((x,nearest_surface(x,z)-offset,z))
                    if r>0 and (r-1,j+1) in index:
                        faces.append((index[r-1,j],index[r,j],index[r-1,j+1]))
                        if j>0:
                            faces.append((index[r-1,j],index[r,j-1],index[r,j]))
        return mesh(name,verts,faces,[mat],lambda i,co:weighted(co))
    if not is_female:
        patch('Ivory waistcoat', [(-.073,.854),(-.077,.802),(0,.711),(.077,.802),(.073,.854)],shirt)
        for sign in [-1,1]:
            patch('Shawl lapel', [(sign*.050,.852),(sign*.103,.835),(sign*.066,.761),(0,.707),
                 (sign*.017,.761),(sign*.076,.828)],lining,.009)
            patch('Bow tie',[(0,.824),(sign*.046,.839),(sign*.049,.813),(0,.818)],shoe,.014)
        verts=[]; faces=[]
        for side in [-1,1]:
            start=len(verts)
            for r in range(14):
                v=r/13
                for c in range(12):
                    u=c/11
                    x=side*(.009+(.152-.046*v)*u+.060*v)
                    y=.108+.046*math.sin(u*math.pi)+.066*v
                    verts.append((x,y,level(.598-.205*v+.031*v*u)))
                    if r and c:
                        k=len(verts)-1; faces.append((k,k-1,k-13,k-12) if side>0 else (k-12,k-13,k-1,k))
        mesh('Cutaway coat tails',verts,faces,[silk],lambda i,co:{
            'pelvis':1-max(0,(level(.57)-co[2])/(h*.33)),
            'thigh_L' if co[0]>0 else 'thigh_R':max(0,(level(.57)-co[2])/(h*.33))
        }).data.materials[0].use_backface_culling=False
    else:
        # Fitted satin bodice, bias-cut skirt with a high side slit and natural fold profiles.
        verts=[]; faces=[]; indices=[]
        for r in range(35):
            t=r/34
            for c in range(95):
                u=c/94
                cut=.014+.33*t**1.60
                angle=.58+cut+(math.tau-2*cut)*u
                rx=.127+.225*t**1.48+.065*math.sin(t*math.pi)**1.2
                ry=.108+.154*t**1.55+.085*math.sin(t*math.pi)**1.25
                fold=(.012*math.sin(angle*11+t*4)+.008*math.cos(angle*19-t*5))*t**1.25
                x=math.sin(angle)*(rx+fold)
                y=-math.cos(angle)*(ry+fold) + .035*t
                z=level(.628-.418*t)+(.044*math.cos(angle)+.026*math.sin(angle*3))*t**3
                verts.append((x,y,z))
                if r and c:
                    k=len(verts)-1
                    faces.append((k-96,k-95,k,k-1))
                    indices.append(int(r==34 or c in {1,94}))
        def skirt_weight(i,co):
            x,y,z=co
            t=i//95/34
            leg=.66*t**1.14
            share=max(0,min(1,.5+x/.27))
            return {'pelvis':1-leg,'thigh_L':leg*share,'thigh_R':leg*(1-share)}
        mesh('Bias-cut slit skirt',verts,faces,[silk,lining],skirt_weight,indices)
    # Oval-toed dance shoes are built as closed leather shells so toes read as footwear.
    for side in [-1,1]:
        foot='foot_L' if side>0 else 'foot_R'
        co=rig.data.bones[foot].head_local
        verts=[]; faces=[]
        profiles=[(-.168,.012,.028),(-.151,.044,.032),(-.105,.048,.047),(-.045,.041,.052),
                  (.014,.037,.075),(.047,.032,.062),(.056,.012,.045)]
        for r,(y,w,roof) in enumerate(profiles):
            for j in range(25):
                a=math.tau*j/24
                x=co.x+side*.019+math.cos(a)*w
                z=minz+.011+roof*max(0,math.sin(a))+.007*min(0,math.sin(a))
                verts.append((x,co.y+y,z))
                if r and j:
                    k=len(verts)-1;faces.append((k-26,k-25,k,k-1))
        faces.append(tuple(reversed(range(24))))
        faces.append(tuple(range(25*6,25*6+24)))
        mesh('Contoured ballroom shoe',verts,faces,[shoe],lambda i,co:{foot:1})

    # Follow the anatomical head surface, without picking up shoulders or eyes.
    head_faces=[tuple(p.vertices) for p in body.data.polygons if p.center.z>level(.895)]
    head_bvh=BVHTree.FromPolygons(pos,head_faces)
    verts=[]; faces=[]; indices=[]
    center=Vector((0,-.028,level(.945)))
    rows=35; cols=110
    for r in range(rows):
        t=r/(rows-1)
        for c in range(cols+1):
            a=math.tau*c/cols+.145*math.sin(t*math.pi)*math.cos(math.tau*c/cols)
            front=math.cos(a)
            edge=1.73-.43*front if not is_female else 1.83-.45*front
            polar=(1-t)*.026+t*edge
            d=Vector((math.sin(a)*math.sin(polar),-math.cos(a)*math.sin(polar),math.cos(polar)))
            hit,_,_,_=head_bvh.ray_cast(center+d*.16,-d,.16)
            rough=.0018*math.sin(c*.95+t*9)+.0006*math.sin(c*2.2+t*3.5)
            if hit and .03 < (hit-center).length < .137:
                v=hit+d*(.009+rough+.007*(1-t)*max(0,front))
            else:
                v=center+Vector((.074*d.x,.093*d.y,.093*d.z))
            verts.append(tuple(v))
            if r and c:
                k=len(verts)-1; faces.append((k-cols-2,k-1,k,k-cols-1))
                indices.append([0,0,1,0,2,1,0,3,1,0,1][(c+(r//16))%11])
    mesh('Sculpted swept hair',verts,faces,hair_mats,lambda i,co:{'head':1},indices)
    if is_female:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=28,ring_count=16,location=(0,.081,level(.922)))
        bun=bpy.context.object
        bun.name='Low chignon'
        bun.scale=(.062,.055,.061)
        bpy.ops.object.transform_apply(location=True,rotation=False,scale=True)
        bun.parent=rig
        mod=bun.modifiers.new('Head skin','ARMATURE'); mod.object=rig
        group=bun.vertex_groups.new(name='head'); group.add(list(range(len(bun.data.vertices))),1,'REPLACE')
        bun.data.materials.append(hair_mats[1])
        for p in bun.data.polygons: p.use_smooth=True

    bm=bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[bm.faces[i] for i in remove_faces],context='FACES')
    bm.to_mesh(body.data)
    bm.free()
    for o in list(scene.objects):
        if o not in {body,rig} and o.parent!=rig: bpy.data.objects.remove(o,do_unlink=True)
    filename='dancer-ivory.glb' if is_female else 'dancer-midnight.glb'
    if '--editable' in sys.argv:
        bpy.data.orphans_purge(do_recursive=True)
        for image in bpy.data.images:
            if image.source != 'FILE':
                continue
            name=Path(image.filepath).name
            replacement=TEXTURES/name
            if not image.packed_file and replacement.is_file():
                image.filepath=str(replacement)
                image.pack()
            if image.packed_file:
                image.filepath='//textures/'+name
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/Path(filename).with_suffix('.blend')),compress=True)
        return
    bpy.ops.export_scene.gltf(filepath=str(OUT/filename),export_format='GLB',
        export_animations=False,export_skins=True,export_extras=True,
        export_image_format='JPEG',export_jpeg_quality=89)
    print('EXPORTED',filename,minz,maxz)
    for m in list(bpy.data.materials):
        if m.users==0: bpy.data.materials.remove(m)

make_dancer(False)
make_dancer(True)
