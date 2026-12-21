import json, datetime, pathlib, urllib.request, time
ROOT=pathlib.Path(__file__).resolve().parents[1]
DATA=ROOT/'data'
DATA.mkdir(exist_ok=True)
BASE='https://api-live.euroleague.net/v2/competitions/E/seasons'
def fetch(url):
    for attempt in range(3):
        try:
            req=urllib.request.Request(url,headers={'Accept':'application/json','User-Agent':'BasketAI-Max/1.0'})
            with urllib.request.urlopen(req,timeout=45) as r:
                return json.load(r)
        except Exception:
            if attempt==2: raise
            time.sleep(2**attempt)
def save(path,obj):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False),encoding='utf-8')
    tmp.replace(path)
def rows(obj):
    if isinstance(obj,list): return obj
    if isinstance(obj,dict):
        for k in ('data','games','items','results'):
            if isinstance(obj.get(k),list): return obj[k]
    raise ValueError('Unknown response schema')
def main():
    today=datetime.datetime.now(datetime.timezone.utc).date()
    year=today.year-(today.month<7)
    status={}
    for y in range(year-5,year+1):
        path=DATA/f'E{y}.json'
        try:
            old=json.loads(path.read_text()) if path.exists() else []
            if y<year-1 and old:
                status[str(y)]={'count':len(old),'cached':True}
                continue
            fresh=rows(fetch(f'{BASE}/E{y}/games'))
            if not fresh or not all(isinstance(g,dict) for g in fresh): raise ValueError('Empty or invalid season')
            def key(g):
                for k in ('gameCode','gamecode','code','id'):
                    if g.get(k) is not None: return str(g[k])
                raise ValueError('Missing game identifier')
            merged={key(g):g for g in old}
            merged.update({key(g):g for g in fresh})
            if len(fresh)<len(old)*0.8: raise ValueError('Unexpectedly incomplete feed')
            save(path,list(merged.values()))
            status[str(y)]={'count':len(merged),'fetched':len(fresh)}
        except Exception as e:
            status[str(y)]={'error':str(e)}
    save(DATA/'status.json',{'updated':datetime.datetime.now(datetime.timezone.utc).isoformat(),'seasons':status,'current':year})
    print(json.dumps(status,indent=2))
    if any('error' in v for v in status.values()): raise SystemExit(1)
if __name__=='__main__': main()
