"""Generate original, deterministic food illustrations for the interface."""
import random, math
from pathlib import Path
out=Path(__file__).resolve().parents[1]/'frontend'/'public'/'images'
out.mkdir(parents=True,exist_ok=True)
palettes=[('#f3b56f','#e7ad50','#b84324'),('#e9b781','#f0d28a','#9d3b21'),('#d1b18a','#dba35c','#a84c2d'),('#e5b992','#e8c777','#9b5627')]
for k,(rim,grain,curry) in enumerate(palettes):
 r=random.Random(30+k)
 s=['''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 440"><defs>
 <radialGradient id="plate"><stop stop-color="#ffdfad"/><stop offset=".8" stop-color="'''+rim+'''"/><stop offset="1" stop-color="#b96d3c"/></radialGradient>
 <radialGradient id="food"><stop stop-color="#db8440"/><stop offset="1" stop-color="'''+curry+'''"/></radialGradient>
 <linearGradient id="cube" x2=".8" y2="1"><stop stop-color="#fff0bd"/><stop offset=".55" stop-color="#f6c36b"/><stop offset="1" stop-color="#bd6029"/></linearGradient>
 <filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10"/></filter>
 <clipPath id="inside"><circle cx="260" cy="211" r="151"/></clipPath></defs>
 <ellipse cx="269" cy="234" rx="190" ry="177" fill="#562b16" opacity=".24" filter="url(#shadow)"/>
 <circle cx="260" cy="211" r="184" fill="url(#plate)" stroke="#b87849" stroke-width="2"/>
 <circle cx="260" cy="211" r="174" fill="none" stroke="#ffe1a8" stroke-width="2" opacity=".8"/>
 <circle cx="260" cy="211" r="160" fill="#aa5d31"/><circle cx="260" cy="211" r="151" fill="url(#food)"/>
 <g clip-path="url(#inside)">''']
 # Rice spread across the left half, with individual grains and toasted flecks.
 s.append(f'<path d="M110 48 Q265 43 274 120 Q221 200 260 278 Q234 349 119 369Z" fill="{grain}"/>')
 for _ in range(1200):
  x=r.uniform(108,277); y=r.uniform(57,367)
  if x>247+20*math.sin(y/42): continue
  col=r.choice(['#fff1bb','#ffe2a0','#e6ad52','#f4c66b','#c88a39','#fff0c2'])
  s.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{r.uniform(3,6):.1f}" ry="1.55" transform="rotate({r.randrange(180)} {x:.1f} {y:.1f})" fill="{col}"/>')
 for _ in range(150):
  x=r.uniform(255,412);y=r.uniform(60,365)
  s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r.uniform(.6,2):.1f}" fill="{r.choice(["#f2a64d","#8b351d","#f8c06b"])}" opacity=".6"/>')
 for x,y in [(296,116),(337,135),(278,165),(325,183),(369,193),(293,218),(342,241),(377,260),(295,278),(329,307),(367,315),(270,328),(384,148)]:
  a=r.randrange(-30,30)
  s.append(f'<g transform="translate({x} {y}) rotate({a})"><rect x="-13" y="-11" width="29" height="27" rx="4" fill="#79351c" opacity=".5"/><path d="M-15 -13 L9 -16 16 -7 13 10 -12 13 -17 3Z" fill="url(#cube)" stroke="#bb632c" stroke-width="1.5"/><path d="M-15 -13 L-10 -6 16 -7 M-10 -6 L-12 13" fill="none" stroke="#fff0b0" stroke-width="2" opacity=".7"/></g>')
 # Tomato slices
 for x,y in [(186,112),(214,290),(177,258)]:
  s.append(f'<g transform="translate({x} {y}) rotate(-18)"><ellipse rx="21" ry="15" fill="#ac3225"/><ellipse rx="18" ry="12" fill="#ef6440"/><path d="M-15 0 Q0 -5 15 0 M0 -10 Q-4 0 0 10" stroke="#ffad69" stroke-width="2" fill="none"/></g>')
 # Coriander leaves and stems
 for _ in range(35):
  x=r.uniform(145,389);y=r.uniform(85,340);a=r.randrange(360)
  s.append(f'<g transform="translate({x:.1f} {y:.1f}) rotate({a})"><path d="M0 9 Q-2 1 0 -5" stroke="#53752c" stroke-width="1.5" fill="none"/><path d="M0 1 Q-12 -1 -9 -7 Q-3 -9 0 -3 Q-4 -15 2 -14 Q8 -13 5 -5 Q12 -11 13 -5 Q14 1 0 1Z" fill="{r.choice(["#54792f","#759342","#3e692b","#8aa34c"])}"/></g>')
 s.append('''</g><g transform="translate(145 160) rotate(-22)"><path d="M-25 0 A25 25 0 0 1 25 0Z" fill="#74943d" stroke="#53752c" stroke-width="2"/><path d="M-20 -2 A20 20 0 0 1 20 -2Z" fill="#c4d774"/><path d="M0 -2 L-13 -15 M0 -2 L0 -21 M0 -2 L13 -15" stroke="#eff0a3" stroke-width="2"/></g></svg>''')
 (out/f'bowl-{k}.svg').write_text(''.join(s),encoding='utf8')

# A folded dosa platter, a noodle bowl, and a small thali provide variety in the cards.
defs='''<defs><radialGradient id="p"><stop stop-color="#fff0d4"/><stop offset=".83" stop-color="#eac599"/><stop offset="1" stop-color="#bc8556"/></radialGradient><linearGradient id="g" x2=".8" y2="1"><stop stop-color="#f7cb70"/><stop offset=".55" stop-color="#d9913b"/><stop offset="1" stop-color="#a95b29"/></linearGradient></defs>'''
def start():
 return ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 440">',defs,'<ellipse cx="266" cy="229" rx="188" ry="175" fill="#60442b" opacity=".16"/><circle cx="260" cy="211" r="182" fill="url(#p)" stroke="#b78054" stroke-width="2"/><circle cx="260" cy="211" r="164" fill="none" stroke="#fff0ca" stroke-width="3"/>']
def bowl(s,x,y,fill,rad=39):
 s.append(f'<circle cx="{x+2}" cy="{y+4}" r="{rad}" fill="#745239" opacity=".35"/><circle cx="{x}" cy="{y}" r="{rad}" fill="url(#p)"/><circle cx="{x}" cy="{y}" r="{rad-7}" fill="{fill}"/>')
 r=random.Random(x+y)
 for _ in range(25):
  a=r.random()*6.28; d=r.random()*(rad-10)
  s.append(f'<circle cx="{x+math.cos(a)*d:.1f}" cy="{y+math.sin(a)*d:.1f}" r="1.8" fill="{r.choice(["#71833e","#efbd61","#944722"])}"/>')
s=start();bowl(s,346,131,'#e7d49e');bowl(s,366,220,'#a74724')
s.append('<g transform="rotate(-24 235 220)"><path d="M116 160 Q230 132 318 157 L328 247 Q223 269 118 240Z" fill="url(#g)" stroke="#aa622a" stroke-width="3"/><ellipse cx="121" cy="200" rx="16" ry="40" fill="#9e5728"/><ellipse cx="122" cy="200" rx="11" ry="32" fill="#e3ae52"/>')
r=random.Random(8)
for _ in range(230):
 x=r.uniform(140,311);y=r.uniform(164,238);s.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{r.uniform(1,3):.1f}" ry="1.2" fill="#8d4c25" opacity=".48"/>')
s.append('</g></svg>');(out/'bowl-1.svg').write_text(''.join(s),encoding='utf8')
s=start();s.append('<circle cx="260" cy="211" r="153" fill="#9e5433"/><circle cx="260" cy="211" r="145" fill="#9b5c35"/><defs><clipPath id="noodles"><circle cx="260" cy="211" r="145"/></clipPath></defs><g clip-path="url(#noodles)">');r=random.Random(22)
for _ in range(110):
 a=r.random()*6.28;d=r.random()*121;x=260+math.cos(a)*d;y=211+math.sin(a)*d
 s.append(f'<path d="M{x:.1f} {y:.1f} q-20 -19 -32 2 t-30 9" fill="none" stroke="{r.choice(["#f1b85d","#e6a14b","#ffd283"])}" stroke-width="4" stroke-linecap="round"/>')
# Keep the noodle strokes inside the plate.
for _ in range(65):
 a=r.random()*6.28;d=r.random()*130;x=260+math.cos(a)*d;y=211+math.sin(a)*d
 s.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="5" ry="3" fill="{r.choice(["#61843c","#b84228","#e9c985"])}"/>')
s.append('</g></svg>');(out/'bowl-2.svg').write_text(''.join(s),encoding='utf8')
s=start();bowl(s,182,130,'#c07135',43);bowl(s,270,113,'#788447',39);bowl(s,350,155,'#a74324',42);bowl(s,367,244,'#e1c587',39)
s.append('<ellipse cx="215" cy="249" rx="77" ry="72" fill="#d9984b" stroke="#ad6b30" stroke-width="3"/>');r=random.Random(12)
for _ in range(90):
 a=r.random()*6.28;d=r.random()*63;x=215+math.cos(a)*d;y=249+math.sin(a)*d
 s.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="3" ry="1.8" fill="#9d5c2a" opacity=".65"/>')
s.append('</svg>');(out/'bowl-3.svg').write_text(''.join(s),encoding='utf8')
