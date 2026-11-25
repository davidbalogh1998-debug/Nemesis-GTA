import sys, base64, json, gzip
sys.path.insert(0,'/home/claude/glb')
from load import *
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import time; t0=time.time()
def cat(name):
  L=layer(name); Ps=[];Is=[];o=0
  for pos,pal,idx in L: Ps.append(pos); Is.append(idx+o); o+=len(pos)
  return np.concatenate(Ps).astype(np.float64), np.concatenate(Is).reshape(-1,3)
# ground model: land + roads vertices (roads lie on terrain)
LP,_=cat('land'); RP,_=cat('roads')
G=np.concatenate([LP,RP])
# bin to 8m cells keeping min Y to drop vertical walls
key=np.floor(G[:,[0,2]]/8).astype(np.int64); k1=key[:,0]*100000+key[:,1]
order=np.lexsort((G[:,1],k1)); k1s=k1[order]; first=np.r_[True,k1s[1:]!=k1s[:-1]]
Gp=G[order][first]; print('ground pts',len(Gp),time.time()-t0)
interp=LinearNDInterpolator(Gp[:,[0,2]],Gp[:,1]); tree=cKDTree(Gp[:,[0,2]]); print('tri done',time.time()-t0)
def ground(xz):
  g=interp(xz); bad=np.isnan(g)
  if bad.any(): g[bad]=Gp[tree.query(xz[bad])[1],1]
  return g
def comps(P,I):
  key=np.round(P*20).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel()
  e=np.concatenate([I[:,[0,1]],I[:,[1,2]]])
  g=coo_matrix((np.ones(len(e)),(inv[e[:,0]],inv[e[:,1]])),shape=(inv.max()+1,)*2)
  nc,lab=connected_components(g,directed=False); return nc,lab[inv]
def build(name, minext):
  P,I=cat(name); nc,comp=comps(P,I)
  mn=np.full((nc,2),1e9); mx=np.full((nc,2),-1e9); np.minimum.at(mn,comp,P[:,[0,2]]); np.maximum.at(mx,comp,P[:,[0,2]])
  keepc=(mx-mn).max(1)>=minext
  # ground under each component: at component footprint centre, but never above component min Y
  cen=(mn+mx)/2; gr=ground(cen); base=np.full(nc,1e9); np.minimum.at(base,comp,P[:,1])
  gr=np.minimum(gr,base)
  tk=keepc[comp[I[:,0]]]; I=I[tk]
  used=np.zeros(len(P),bool); used[I.ravel()]=True; remap=np.cumsum(used)-1; I=remap[I]; P=P[used]; comp=comp[used]
  h=np.maximum(0,(P[:,1]-gr[comp])/32.0)
  top=np.full(nc,-1e9); np.maximum.at(top,comp,P[:,1])
  rng=np.random.default_rng(7); sh=rng.integers(0,256,nc).astype(np.uint8)
  bh=np.clip((top-gr)/32.0*12,0,255).astype(np.uint8)
  x=P[:,0]/32+512; z=P[:,2]/32+512
  q=np.stack([np.clip(x*64,0,65535),np.clip(h*1000,0,65535),np.clip(z*64,0,65535)],1).astype(np.uint16)
  attr=np.stack([sh[comp],bh[comp]],1).astype(np.uint8)
  flat=I.astype(np.int64).ravel(); d=np.diff(np.r_[0,flat]).astype(np.int32)
  print(name,'kept comps',keepc.sum(),'/',nc,'verts',len(P),'tris',len(I),'max h m',(top-gr).max(),time.time()-t0)
  qd=np.diff(np.r_[[[0,0,0]],q.astype(np.int32)],axis=0).astype(np.int16)
  qp=qd.view(np.uint8).reshape(-1,3,2).transpose(2,1,0).tobytes()
  return dict(n=int(len(P)),t=int(len(I))), qp+attr.tobytes()+d.tobytes()
out={}; blob=b''
for nm,me in [('buildings',0),('buildingdetail',3)]:
  hdr,raw=build(nm,me); hdr['off']=len(blob); hdr['len']=len(raw); blob+=raw; out[nm]=hdr
  blob+=b'\0'*((-len(blob))%4)
gz=gzip.compress(blob,9,mtime=0); print('raw',len(blob)/1e6,'gz',len(gz)/1e6)
open('/home/claude/hu/b3d.js','w').write('window.B3D_META='+json.dumps(out)+';window.B3D="'+base64.b64encode(gz).decode()+'";')
