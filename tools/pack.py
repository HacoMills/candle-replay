"""Create lossless, compressed OHLCV chunks usable over HTTPS and file://."""
import base64,gzip,json,datetime as dt,os
import numpy as np
import pandas as pd
from pathlib import Path
from download import archive,symbols,here
dest=here.parent/'data'
dest.mkdir(parents=True,exist_ok=True)
def pack(k,x):
    t,o,h,l,c,v=x.T
    step=lambda a:next(d for d in (1000000,100000,10000,1000,100,10,1) if (a%d==0).all())
    ps=step(x[:,1:5])
    vs=step(v)
    o,h,l,c=(z//ps for z in (o,h,l,c))
    v=v//vs
    z=np.stack([np.diff(t,prepend=0),o-np.r_[0,c[:-1]],h-np.maximum(o,c),np.minimum(o,c)-l,c-o,v%2**30,v//2**30])
    assert z.max()<2**31 and z.min()>=-2**31,(k,z.max(),z.min())
    data=z.astype('<i4').view('u1').reshape(7,len(t),4).transpose(0,2,1).tobytes()
    b=base64.b64encode(gzip.compress(data,compresslevel=5,mtime=0)).decode('ascii')
    (dest/(k+'.js')).write_text(f'feed("{k}",{len(t)},{10**8//ps},{10**8//vs},"{b}")',encoding='ascii')
def aggregate(x,interval):
    ts=x[:,0]//interval*interval
    idx=np.flatnonzero(np.r_[True,ts[1:]!=ts[:-1]])
    return np.stack((ts[idx],x[idx,1],np.maximum.reduceat(x[:,2],idx),np.minimum.reduceat(x[:,3],idx),x[np.r_[idx[1:]-1,-1],4],np.add.reduceat(x[:,5],idx)),axis=1)
def convert(frame):
    x=frame.to_numpy(dtype=float)
    x[:,0]=x[:,0]//np.where(x[:,0]>1e14,60000000,60000)
    x[:,1:]*=10**8
    return np.rint(x).astype(np.int64)
def main():
    until=int((archive/'until.txt').read_text())//60000
    catalogue={}
    for symbol in symbols:
        short=symbol[:-4]
        parts,months,gaps=[],[],[]
        tail=json.loads((archive/f'{symbol}-tail.json').read_text())
        raw=convert(pd.DataFrame([r[:6] for r in tail])) if tail else np.empty((0,6),np.int64)
        end=dt.datetime.fromtimestamp((until-1)*60,dt.timezone.utc)
        previous=None
        for p in pd.period_range('2017-08',end.strftime('%Y-%m'),freq='M'):
            base=archive/f'{symbol}-1m-{p}.zip'
            if base.exists():files=[base]
            else:files=sorted(archive.glob(f'{symbol}-1m-{p}-*.zip'))
            group=[convert(pd.read_csv(f,header=None,usecols=range(6))) for f in files]
            group.append(raw[(raw[:,0]>=p.start_time.timestamp()/60)&(raw[:,0]<(p+1).start_time.timestamp()/60)])
            x=np.concatenate(group)
            x=x[x[:,0]<until]
            assert len(x)>0,p
            if np.any(np.diff(x[:,0])<=0):
                uniq=np.unique(x,axis=0)
                if len(np.unique(uniq[:,0]))!=len(uniq):
                    print(symbol,p,'same-minute segments',len(x)-len(np.unique(x[:,0])))
                    uniq=aggregate(x[np.argsort(x[:,0],kind='stable')],1)
                x=uniq
            t,o,h,l,c,v=x.T
            assert (l<=np.minimum(o,c)).all() and (h>=np.maximum(o,c)).all() and (l>0).all() and (v>=0).all(),(symbol,p)
            delta=np.diff(t,prepend=t[0]-1 if previous is None else previous)
            gaps.extend([[int(t[i]-delta[i]+1),int(t[i])] for i in np.flatnonzero(delta>1)])
            previous=t[-1]
            months.append([int(t[0]),int(t[-1]),len(t)])
            pack(short+'-'+str(p),x)
            parts.append(aggregate(x,15))
        y=np.concatenate(parts)
        pack(short+'-15',y)
        assert months[0][0]==1502942400//60 and months[-1][1]==until-1
        catalogue[short]=dict(first=months[0][0],end=until,gaps=gaps,counts=[sum(v[2] for v in months),len(y),len(aggregate(y,240)),len(aggregate(y,1440))])
        print(symbol,catalogue[short]['counts'],'gaps',len(gaps),sum(e-s for s,e in gaps),'mins',flush=True)
    names=json.loads((here/'exchange.json').read_text(encoding='utf8'))['symbols']
    coins=sorted([s['baseAsset'] for s in names if s['quoteAsset']=='USDT' and s['status']=='TRADING' and s['isSpotTradingAllowed']])
    print('symbols',len(coins),'data',sum(f.stat().st_size for f in dest.glob('*.js')))
    (dest/'market.js').write_text('const MARKET='+json.dumps(catalogue,separators=(',',':'))+',COINS='+json.dumps(coins)+';',encoding='utf8')
if __name__=='__main__':main()

