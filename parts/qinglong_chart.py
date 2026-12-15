#!/usr/bin/env python3
"""Qinglong chart renderer: JSON on stdin, PNG on stdout; no network access."""
import sys, os, json, math
from PIL import Image, ImageDraw, ImageFont
spec=json.load(sys.stdin)
rows=spec['accounts']
if not rows: raise ValueError('empty chart')
font=os.environ.get('ZEEKR_CHART_FONT','/ql/data/scripts/.zeekr-chart-runtime/font.ttf')
if not os.path.isfile(font): raise RuntimeError('chart font missing')
cache={}
def F(n):
    if n not in cache:
        face=ImageFont.truetype(font,n)
        try: face.set_variation_by_name('Regular')
        except (OSError, ValueError, AttributeError): pass
        cache[n]=face
    return cache[n]
# Keep both photos the same size, widening the plot beyond 15 columns.
capacity=max(len(rows),math.ceil(spec.get('total',len(rows))/spec.get('pages',1)))
W,H=1800+100*max(0,capacity-15),2406
if W+H>10000: raise ValueError('photo too large')
im=Image.new('RGB',(W,H),'#f2f5fa'); d=ImageDraw.Draw(im)
def text(pos,s,size=30,fill='#17243b',anchor=None,stroke=0):
    d.text(pos,str(s),font=F(size),fill=fill,anchor=anchor,stroke_width=stroke,stroke_fill=fill)
def mask_name(value):
    name=str(value or '').strip()
    return name[0]+'**' if len(name)>1 else '*'
def fit(s,width,size):
    s=str(s)
    if d.textlength(s,font=F(size))<=width: return s
    while s and d.textlength(s+'…',font=F(size))>width: s=s[:-1]
    return s+'…'
for dy in (7,4): d.rounded_rectangle((60,38+dy,W-60,222+dy),radius=28,fill='#e3eaf3')
d.rounded_rectangle((60,38,W-60,222),radius=28,fill='white',outline='#dce5f0',width=2)
d.rounded_rectangle((99,80,170,151),radius=20,fill='#315ee7')
text((134,90),'Z',46,'white',anchor='ma')
text((195,70),'ZEEKR',49,'#14233a',stroke=1)
text((195,139),fit('签到报告 · '+spec.get('tag','签到'),900,31),31,'#41516b')
text((W-102,89),fit(spec.get('time',''),1000,30),30,'#31425c',anchor='ra')
count=str(spec.get('total',len(rows)))+' 个账号'
if spec.get('pages',1)>1: count+='  ·  '+str(spec['page'])+'/'+str(spec['pages'])
text((W-102,143),count,26,'#586a83',anchor='ra')
panels=[('碎片','本月脚本记录','frag','个','#008f82'),('能量','本次领取','energy','g','#2464d9'),('极值','本月到账','extreme','KR','#7952c7'),('七日极值','本月到账','week','KR','#cc761a'),('极分','本月到账','points','分','#bc456a')]
for row,(title,subtitle,key,unit,color) in enumerate(panels):
    top=248+row*406
    d.rounded_rectangle((60,top+5,W-60,top+385),radius=26,fill='#e3eaf3')
    d.rounded_rectangle((60,top,W-60,top+380),radius=26,fill='white',outline='#dce5f0',width=2)
    d.rounded_rectangle((98,top+35,108,top+76),radius=5,fill=color)
    text((126,top+27),title,38,'#14233a',stroke=1)
    text((126+len(title)*39,top+37),'  /  '+subtitle,27,'#53647e')
    text((W-108,top+39),'单位 '+unit,25,'#53647e',anchor='ra')
    left,right=155,W-140; y0=top+238; ytop=top+112
    vals=[a.get(key) for a in rows if isinstance(a.get(key),(int,float)) and not isinstance(a.get(key),bool) and math.isfinite(a.get(key)) and a.get(key)>=0]
    maximum=max(vals,default=0)
    for j in range(3):
        y=round(y0-(y0-ytop)*j/2); d.line((left-25,y,right+25,y),fill='#dfe6ef',width=2)
    stride=(right-left)/len(rows)
    for i,a in enumerate(rows):
        xc=int(left+stride*(i+.5)); val=a.get(key)
        unknown=not isinstance(val,(int,float)) or isinstance(val,bool) or not math.isfinite(val) or val<0
        h=0 if unknown or maximum==0 else round(110*val/maximum)
        if h: d.rounded_rectangle((xc-23,y0-h,xc+23,y0),radius=7,fill=color)
        elif not unknown: d.ellipse((xc-5,y0-5,xc+5,y0+5),fill='#70829a')
        marked=(key=='week' and a.get('week_unknown')) or (key=='extreme' and a.get('extreme_unknown'))
        label='?' if unknown else str(val)+('*' if marked else '')
        label=fit(label,stride-4,30)
        bounds=d.textbbox((0,0),label,font=F(30))
        lx=xc-d.textlength(label,font=F(30))/2
        ly=y0-h-12-bounds[3]
        text((int(lx),int(ly)),label,30,'#9a4910' if unknown or marked else '#172c47')
        text((xc,y0+13),f"{a['index']:02d}",25,'#465a76',anchor='ma')
        text((xc,y0+51),fit(mask_name(a.get('name')),stride-7,24),24,'#344761',anchor='ma')
text((90,2308),'? = 数据未获取；碎片从新版本开始记录，历史可能不完整。',26,'#6d4c11')
text((90,2346),'极值与极分为官方本月到账；七日极值已包含在极值总数中。',25,'#475b76')
im.save(sys.stdout.buffer,format='PNG',optimize=True)
