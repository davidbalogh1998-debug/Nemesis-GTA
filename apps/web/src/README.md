# Webes felület – forrás

Az `apps/web/index.html` egyetlen önálló fájl; ebből a mappából épül:

```bash
cd apps/web/src && python3 build.py && mv index.html ../index.html
```

- `life.js` – CORE 6.0 NEMESIS LIFE oldalak + CORE 5.1 felületi kiegészítések (az `app.js` után fűződik be)
- `app.js` – a teljes kliens (demó mód + élő mód: 2.0 tulajdonrendszer, 3.0 élő gazdaság a `CORE ENGINE 3.0 – ÉLŐ GAZDASÁG` szakasztól)
- `style.css`, `index.src.html` – dizájn és váz
- `a/` – képek, `map.html` – a beágyazott magyarított térkép (Open GTA 6 Map alapján, CC BY 4.0)
