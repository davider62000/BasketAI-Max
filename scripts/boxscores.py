import json, datetime, time, urllib.request, urllib.error
from update import DATA, BASE, save

def fetch_box(url):
    req=urllib.request.Request(url,headers={'Accept':'application/json','User-Agent':'BasketAI-Max/1.0'})
    with urllib.request.urlopen(req,timeout=30) as response:
        return json.load(response)

def main(limit=60):
    now=datetime.datetime.now(datetime.timezone.utc)
    pending=[]
    for path in sorted(DATA.glob('E[0-9][0-9][0-9][0-9].json')):
        for g in json.loads(path.read_text()):
            if g.get('played') is not True: continue
            try:
                d=datetime.datetime.fromisoformat((g.get('utcDate') or g['date']).replace('Z','+00:00'))
                if d.tzinfo is None: d=d.replace(tzinfo=datetime.timezone.utc)
                if d>=now: continue
                pending.append((d,g['season']['code'],int(g['gameCode'])))
            except (ValueError,KeyError,TypeError): continue
    pending=sorted(set(pending),reverse=True)
    root=DATA/'boxscores'; root.mkdir(exist_ok=True)
    attempted=0; errors=[]
    for _,season,code in pending:
        folder=root/season; folder.mkdir(exist_ok=True)
        path=folder/f'{code}.json'
        if path.exists(): continue
        if attempted>=limit: break
        attempted+=1
        try:
            j=fetch_box(f'{BASE}/{season}/games/{code}/stats'); x=j.get('data',j)
            for side in ('local','road'):
                if not x[side].get('players') or not isinstance(x[side].get('total'),dict): raise ValueError('Incomplete boxscore')
            save(path,x)
        except Exception as e:
            errors.append({'season':season,'game':code,'error':str(e)})
            if isinstance(e,urllib.error.HTTPError) and e.code in (429,503):
                print('Server requested slowdown; stopping until next scheduled cycle',e.headers.get('Retry-After'))
                break
            if len(errors)>=5: break
        time.sleep(3)
    counts={p.name:len(list(p.glob('*.json'))) for p in root.iterdir() if p.is_dir()}
    save(root/'status.json',{'updated':now.isoformat(),'eligible':len(pending),'counts':counts,'attempted':attempted,'errors':errors})
    print(counts,errors)
if __name__=='__main__': main()
