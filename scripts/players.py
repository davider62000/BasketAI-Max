"""Compact, validated historical player rotation archive. No projected roster or injury data."""
import datetime as dt
import math
import json
from update import DATA, save

# Stable columns, one row per player who actually played.
COLS=["id","seconds","pir","points","fgm","fga","threeMade","threeAtt","ftm","fta",
      "reb","assists","steals","turnovers","blocks","fouls","plusMinus","starter"]
KEYS=["valuation","points","fieldGoalsMadeTotal","fieldGoalsAttemptedTotal",
      "fieldGoalsMade3","fieldGoalsAttempted3","freeThrowsMade","freeThrowsAttempted",
      "totalRebounds","assistances","steals","turnovers","blocksFavour","foulsCommited","plusMinus"]
def number(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
def side_rows(side, score):
    total=side["total"]
    duration=total["timePlayed"]
    if not number(duration) or not 2200<=duration<=4200: raise ValueError("invalid match duration")
    seen=set(); rows=[]; names={}
    for x in side["players"]:
        s=x.get("stats") or {}; seconds=s.get("timePlayed")
        if seconds in (None,0): continue # did not participate; do not infer injury
        if not number(seconds) or not 0<seconds<=duration+10: raise ValueError("invalid player time")
        person=x["player"]["person"]; code=str(person.get("code") or "")
        if not code or code in seen: raise ValueError("missing or duplicate player ID")
        vals=[]
        for key in KEYS:
            v=s.get(key)
            if not number(v) or (key not in ("valuation","plusMinus") and v<0):
                raise ValueError("invalid player metric: "+key)
            vals.append(v)
        starter=s.get("startFive")
        if not isinstance(starter,bool): raise ValueError("invalid starting status")
        seen.add(code); names[code]=str(person.get("name") or code)
        rows.append([code,seconds,*vals,int(starter)])
    if len(rows)<5 or abs(sum(x[1] for x in rows)-5*duration)>120:
        raise ValueError("player minutes do not reconcile")
    if sum(x[3] for x in rows)!=score: raise ValueError("player points do not reconcile")
    return rows,names

def main():
    now=dt.datetime.now(dt.timezone.utc)
    games={}; names={}; eligible=0; errors=[]; counts={}
    for path in sorted(DATA.glob("E[0-9][0-9][0-9][0-9].json")):
        for g in json.loads(path.read_text()):
            if g.get("played") is not True: continue
            try:
                date=dt.datetime.fromisoformat((g.get("utcDate") or g["date"]).replace("Z","+00:00"))
                if date.tzinfo is None: date=date.replace(tzinfo=dt.timezone.utc)
                if date>=now: continue
                hs,aw=g["local"]["score"],g["road"]["score"]
                if not number(hs) or not number(aw) or hs==aw: continue
                eligible+=1
                season=g["season"]["code"]; code=int(g["gameCode"])
                box=json.loads((DATA/"boxscores"/season/f"{code}.json").read_text())
                home,hn=side_rows(box["local"],hs); away,an=side_rows(box["road"],aw)
                if set(hn)&set(an): raise ValueError("player appears on both sides")
                games[f"{season}:{code}"]=[home,away]; names.update(hn); names.update(an)
                counts[season]=counts.get(season,0)+1
            except (OSError,ValueError,TypeError,KeyError,ZeroDivisionError) as err:
                errors.append({"game":str(g.get("gameCode")),"season":path.stem,"error":str(err)})
    out={"schema":1,"updated":now.isoformat(),"eligible":eligible,"count":len(games),
         "columns":COLS,"players":len(names),"appearances":sum(len(s) for game in games.values() for s in game),
         "counts":counts,"errors":len(errors),"examples":errors[:20],"names":names,"games":games}
    save(DATA/"players.json",out)
    print(f"Players: {len(games)}/{eligible} validated; {len(names)} players; {len(errors)} excluded")
if __name__=="__main__": main()
