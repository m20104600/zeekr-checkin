import io, json, os, runpy, sys
from pathlib import Path
from PIL import ImageDraw

root=Path(__file__).resolve().parent.parent
os.environ['ZEEKR_CHART_FONT']='/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'
rows=[{'index':i+1,'name':name,'frag':1,'energy':0,'extreme':0,'week':0,'points':0} for i,name in enumerate(['张三','Alice','X','', '13512345678'])]
spec={'accounts':rows,'total':len(rows),'tag':'test','time':'test','page':1,'pages':1}
drawn=[]
original=ImageDraw.ImageDraw.text
def capture(self,xy,text,*args,**kwargs):
    drawn.append(str(text)); return original(self,xy,text,*args,**kwargs)
ImageDraw.ImageDraw.text=capture
class Output:
    def __init__(self): self.buffer=io.BytesIO()
oldin,oldout=sys.stdin,sys.stdout
out=Output()
try:
    sys.stdin=io.StringIO(json.dumps(spec,ensure_ascii=False)); sys.stdout=out
    runpy.run_path(str(root/'parts/qinglong_chart.py'),run_name='__main__')
finally:
    sys.stdin,sys.stdout=oldin,oldout
    ImageDraw.ImageDraw.text=original
assert out.buffer.getvalue().startswith(b'\x89PNG\r\n\x1a\n')
for value in ['张三','Alice','X','13512345678']: assert value not in drawn, value
for value in ['张**','A**','*','1**']: assert drawn.count(value)>=5, (value,drawn.count(value))
for value in ['01','02','03','04','05']: assert drawn.count(value)==5
print('PASS: nicknames masked in all five panels; numbering retained')
