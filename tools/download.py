from pathlib import Path
import io, zipfile, time, datetime as dt, json, threading
from concurrent.futures import ThreadPoolExecutor
import requests
here = Path(__file__).resolve().parent
archive=here/'archives'
archive.mkdir(exist_ok=True)
local=threading.local()
symbols=['BTCUSDT','ETHUSDT']
def get(url,allow404=False):
    if not hasattr(local,'client'): local.client=requests.Session()
    for delay in [1,2,4,8,16]:
        try:
            r=local.client.get(url,timeout=(10,36))
            if allow404 and r.status_code==404: return None
            r.raise_for_status()
            return r.content
        except Exception as err:
            if delay==16: raise
            if delay>=4: print('retry',url,err,flush=True)
            time.sleep(delay)
def download(item):
    symbol,stamp=item
    name=f'{symbol}-1m-{stamp}.zip'
    outfile=archive/name
    if outfile.exists():return True
    period='monthly' if len(stamp)==7 else 'daily'
    data=get(f'https://data.binance.vision/data/spot/{period}/klines/{symbol}/1m/{name}',period=='daily')
    if data is None:return False
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        assert len(z.namelist())==1 and z.testzip() is None
    outfile.write_bytes(data)
    return True
api='https://data-api.binance.vision/api/v3/'
def latest(symbol,start,end):
    rows=[]
    while start<=end:
        a=json.loads(get(f'{api}klines?symbol={symbol}&interval=1m&limit=1000&startTime={start}&endTime={end}'))
        if not a:break
        rows+=a
        start=a[-1][0]+60000
        assert len(rows)<100000
    return rows
def main():
    now=int(json.loads(get(api+'time'))['serverTime'])//60000*60000
    today=dt.datetime.fromtimestamp(now/1000,dt.timezone.utc).date()
    print('UTC time',now,today,flush=True)
    stamps=[f'{y}-{m:02d}' for y in range(2017,today.year+1) for m in range(1,13) if (2017,8)<=(y,m)<(today.year,today.month)]
    items=[(s,st) for st in stamps for s in symbols]
    days=[(s,today.replace(day=d).isoformat()) for d in range(1,today.day) for s in symbols]
    with ThreadPoolExecutor(max_workers=7) as pool:
        for i,r in enumerate(pool.map(download,items)):
            if i%20==0:print(i,'/',len(items),flush=True)
        list(pool.map(download,days))
    for s in symbols:
        d=1
        while d<today.day and (archive/f'{s}-1m-{today.replace(day=d).isoformat()}.zip').exists():d+=1
        start=int(dt.datetime.combine(today.replace(day=d),dt.time(),dt.timezone.utc).timestamp()*1000)
        rows=latest(s,start,now-60000)
        first=json.loads(get(f'{api}klines?symbol={s}&interval=1m&limit=1&startTime=0'))
        print(s,'first',first[0][:6],'tail size',len(rows),'last',rows[-1][:6] if rows else '',flush=True)
        (archive/f'{s}-tail.json').write_text(json.dumps(rows))
    (archive/'until.txt').write_text(str(now))
if __name__=='__main__':main()
