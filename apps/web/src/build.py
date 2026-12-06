import base64,json
imgs={k:'data:image/jpeg;base64,'+base64.b64encode(open(f'a/{k}.jpg','rb').read()).decode() for k in ['logo','portrait','car','house','city','crate','banner','parl','mapclean','herobg']}
h=open('index.src.html').read().replace('/*CSS*/',open('style.css').read()).replace('/*IMG*/',json.dumps(imgs)).replace('/*MAPB64*/',base64.b64encode(open('map.html','rb').read()).decode()).replace('/*JS*/',(lambda a,l: a[:a.rstrip().rfind('})();')]+l+'\n})();\n')(open('app.js').read(),open('life.js').read()+'\n'+open('uw.js').read()+'\n'+open('prison.js').read()+'\n'+open('police.js').read()+'\n'+open('wf.js').read()+'\n'+open('auto.js').read()+'\n'+open('hu.js').read()+'\n'+open('world.js').read()+'\n'+open('fivem.js').read()))
open('index.html','w').write(h); print(len(h))
