#!/usr/bin/env python3
"""Qinglong chart renderer: JSON on stdin, PNG on stdout; no network access."""
import sys, os, json, math
from PIL import Image, ImageDraw, ImageFont

spec=json.load(sys.stdin)
rows=spec['accounts']
if not rows or len(rows)>14: raise ValueError('invalid page size')
font=os.environ.get('ZEEKR_CHART_FONT','/ql/data/scripts/.zeekr-chart-runtime/font.ttf')
if not os.path.isfile(font): raise RuntimeError('chart font missing')
cache={}
def F(n):
    if n not in cache: cache[n]=ImageFont.truetype(font,n)
    return cache[n]
alerts=[(a.get('name') or ('账号 '+str(a['index'])), str(msg)) for a in rows for msg in a.get('alerts',[])]
W,H=1800,2000+(len(alerts)*35+90 if alerts else 0)
im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im)
for y in range(H): d.line((0,y,W,y),fill=(10+int(6*y/H),17+int(5*y/H),32+int(9*y/H)))
def text(pos,s,size=30,fill='#eaf2ff',anchor=None): d.text(pos,str(s),font=F(size),fill=fill,anchor=anchor)
def fit(s,width,size):
    s=str(s)
    if d.textlength(s,font=F(size))<=width:return s
    while s and d.textlength(s+'…',font=F(size))>width:s=s[:-1]
    return s+'…'
d.rounded_rectangle((70,45,1730,235),radius=30,fill='#14233b',outline='#294463',width=2)
text((112,78),fit('ZEEKR · '+spec.get('tag','签到'),1300,54),54)
text((112,157),fit(spec.get('time','')+'  /  '+str(spec.get('total',len(rows)))+' 个账号',1300,30),30,'#99abc3')
if spec.get('pages',1)>1:text((1680,100),f"{spec['page']}/{spec['pages']}",28,'#7be5d6',anchor='ra')
panels=[('碎片 · 本次确认领取','frag','个','#55dccc'),('能量 · 本次确认领取','energy','g','#69adff'),('极值 · 本月脚本累计','extreme','KR','#c899ff'),('七日极值 · 本月脚本记录','week','KR','#ffc47d')]
for row,(title,key,unit,color) in enumerate(panels):
    top=265+row*405
    d.rounded_rectangle((70,top,1730,top+380),radius=26,fill='#142035',outline='#253b56',width=2)
    text((110,top+27),title,36)
    text((1680,top+38),'单位 '+unit,25,'#91a4bd',anchor='ra')
    left,right=150,1660;y0,ytop=top+220,top+92
    vals=[a.get(key) for a in rows if isinstance(a.get(key),(int,float)) and a.get(key)>=0]
    mx=max(vals,default=0);ceiling=max(1,math.ceil(mx*1.15))
    for j in range(3):
        y=round(y0-(y0-ytop)*j/2);d.line((left-22,y,right+22,y),fill='#304057',width=1)
    stride=(right-left)/max(14,len(rows))
    for idx,a in enumerate(rows):
        xc=left+stride*(idx+.5);val=a.get(key)
        isunknown=not isinstance(val,(int,float)) or val<0
        h=0 if isunknown else round((y0-ytop)*val/ceiling)
        if h>0:d.rounded_rectangle((int(xc-22),y0-h,int(xc+22),y0),radius=7,fill=color)
        elif not isunknown:d.ellipse((int(xc-4),y0-4,int(xc+4),y0+4),fill='#57708d')
        text((int(xc),y0-h-32),'?' if isunknown else str(val),24,'#ffbd77' if isunknown else '#d6e5f8',anchor='ma')
        text((int(xc),y0+12),f"{a['index']:02d}",22,'#9db2cc',anchor='ma')
        text((int(xc),y0+49),fit(a.get('name') or '账号',stride-8,19),19,'#b5c4d7',anchor='ma')
        if (key=='week' and a.get('week_unknown')) or (key=='extreme' and a.get('extreme_unknown')):text((int(xc),top+88),'*',26,'#ffbd77',anchor='ma')
    if vals and max(vals)==0 and len(vals)==len(rows):text((1660,top+77),'均为 0',23,'#829ab5',anchor='ra')
text((105,1900),'? = 数据未确认或不可用，不按 0 统计；* = 七日奖励另有未识别项。',25,'#ffcd99')
text((105,1940),'本月累计含七日极值，仅统计脚本记录；每月1日重置，详情请看青龙日志。',24,'#b4c6dc')
if alerts:
    d.rounded_rectangle((70,1980,1730,H-30),radius=26,fill='#142035',outline='#253b56',width=2)
    text((105,1998),'待处理与提醒（详情见青龙日志）',30,'#ffcd99')
    for i,(name,msg) in enumerate(alerts):
        text((105,2045+i*35),fit(name+'：'+msg,1550,22),22,'#d1dceb')
im.save(sys.stdout.buffer,format='PNG',optimize=True)
