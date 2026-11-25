import json, numpy as np
J=json.load(open('/home/claude/glb/gltf.json'))
B=open('/home/claude/glb/geometry.glb','rb').read()
cl=int.from_bytes(B[12:16],'little'); off=20+cl+8
DT={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}
NC={'SCALAR':1,'VEC2':2,'VEC3':3}
def acc(i):
  a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]
  arr=np.frombuffer(B, dtype=DT[a['componentType']], count=a['count']*NC[a['type']], offset=off+v.get('byteOffset',0)+a.get('byteOffset',0))
  return arr.reshape(a['count'],NC[a['type']]) if NC[a['type']]>1 else arr
def layer(name):
  m=[m for m in J['meshes'] if m['name']==name][0]
  out=[]
  for p in m['primitives']:
    out.append((acc(p['attributes']['POSITION']), acc(p['attributes']['_PALETTE']), acc(p['indices']).astype(np.int64)))
  return out
