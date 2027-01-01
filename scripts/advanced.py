"""Build the small, validated pre-match statistics archive from local boxscores."""
import datetime as dt
import json
from pathlib import Path
from update import DATA, save

def side_stats(side, score):
    t = side["total"]
    keys = ("fieldGoalsMadeTotal", "fieldGoalsAttemptedTotal", "fieldGoalsMade3",
            "freeThrowsAttempted", "offensiveRebounds", "defensiveRebounds",
            "turnovers", "points", "timePlayed")
    a = {k: t[k] for k in keys}
    if any(not isinstance(v, (int, float)) or isinstance(v, bool) or v < 0 for v in a.values()):
        raise ValueError("invalid totals")
    if a["points"] != score or not 2200 <= a["timePlayed"] <= 4200:
        raise ValueError("score or playing time mismatch")
    fga, fgm = a["fieldGoalsAttemptedTotal"], a["fieldGoalsMadeTotal"]
    if not fga or not fga >= fgm >= a["fieldGoalsMade3"]:
        raise ValueError("invalid shots")
    poss = fga + .44*a["freeThrowsAttempted"] - a["offensiveRebounds"] + a["turnovers"]
    if not 35 < poss < 150:
        raise ValueError("invalid possessions")
    return a, poss

def summarize(box, home, away):
    h, hp = side_stats(box["local"], home)
    a, ap = side_stats(box["road"], away)
    poss = (hp + ap)/2
    duration = (h["timePlayed"] + a["timePlayed"])/2
    if abs(h["timePlayed"] - a["timePlayed"]) > 60:
        raise ValueError("different playing time")
    pace = poss * 2400/duration
    if not 40 <= pace <= 110:
        raise ValueError("invalid pace")
    def metrics(x, y):
        fga = x["fieldGoalsAttemptedTotal"]
        reb = x["offensiveRebounds"]+y["defensiveRebounds"]
        return [round(v, 4) for v in (
            100*x["points"]/poss, 100*y["points"]/poss, pace,
            (x["fieldGoalsMadeTotal"]+.5*x["fieldGoalsMade3"])/fga,
            x["turnovers"]/poss, x["offensiveRebounds"]/reb if reb else 0,
            x["freeThrowsAttempted"]/fga)]
    return [metrics(h,a), metrics(a,h)]

def main():
    now=dt.datetime.now(dt.timezone.utc)
    games, errors, eligible = {}, [], 0
    for path in sorted(DATA.glob("E[0-9][0-9][0-9][0-9].json")):
        for g in json.loads(path.read_text()):
            if g.get("played") is not True:
                continue
            try:
                date=dt.datetime.fromisoformat((g.get("utcDate") or g["date"]).replace("Z","+00:00"))
                if date.tzinfo is None: date=date.replace(tzinfo=dt.timezone.utc)
                if date >= now: continue
                season=g["season"]["code"]; code=int(g["gameCode"])
                hs, aw=g["local"]["score"],g["road"]["score"]
                if not isinstance(hs,int) or not isinstance(aw,int) or hs==aw: continue
                eligible+=1
                box=json.loads((DATA/"boxscores"/season/f"{code}.json").read_text())
                games[f"{season}:{code}"]=summarize(box,hs,aw)
            except (OSError,ValueError,TypeError,KeyError,ZeroDivisionError) as err:
                errors.append({"game":str(g.get("gameCode")),"season":path.stem,"error":str(err)})
    result={"schema":1,"updated":now.isoformat(),"eligible":eligible,"count":len(games),
            "columns":["offRtg","defRtg","pace","eFG","tovRate","orbRate","ftaRate"],
            "errors":len(errors),"examples":errors[:15],"games":games}
    save(DATA/"advanced.json",result)
    print(f"Advanced: {len(games)}/{eligible} validated; {len(errors)} excluded")
if __name__=="__main__": main()
